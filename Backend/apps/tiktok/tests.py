import datetime
import io
import json
import urllib.error
from unittest.mock import patch

from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from apps.tiktok.models import TikTokScrapeRun, TikTokVideo
from apps.tiktok.services.availability import TikTokAvailabilityChecker
from apps.tiktok.services.exceptions import TikTokScraperError
from apps.tiktok.services.scheduler import _compute_initial_delay_seconds, get_sync_schedule_info
from apps.tiktok.services.schemas import (
    ScrapedTikTokVideo,
    normalize_tiktok_item,
    normalize_ytdlp_entry,
)
from apps.tiktok.services.scraper_backends import (
    BaseTikTokScraperBackend,
    CompositeTikTokBackend,
    HttpRehydrationTikTokBackend,
)
from apps.tiktok.services.sync_service import sync_tiktok_videos, verify_stored_videos


def _make_scraped(
    video_id: str,
    hours_ago: int = 1,
    is_pinned: bool = False,
    username: str = 'elvecinocom011',
    views: int = 100,
) -> ScrapedTikTokVideo:
    published_at = timezone.now() - datetime.timedelta(hours=hours_ago)
    return ScrapedTikTokVideo(
        video_id=video_id,
        account_username=username,
        author_handle=f'@{username}',
        author_name='El Vecino',
        title=f'Video {video_id}',
        description=f'Descripción del video {video_id}',
        video_url=f'https://www.tiktok.com/@{username}/video/{video_id}',
        thumbnail_url=f'https://cdn.example.com/{video_id}.jpg',
        views_count=views,
        likes_count=10,
        comments_count=2,
        shares_count=1,
        is_pinned=is_pinned,
        published_at=published_at,
    )


class _FakeLazyBackend(BaseTikTokScraperBackend):
    """Backend simulado con generador perezoso para verificar detención temprana."""

    strategy_name = 'fake_lazy'

    def __init__(self, items, fail_after=None):
        self.items = items
        self.fail_after = fail_after
        self.yielded_ids = []

    def iter_profile_videos(self, profile_url, username):
        for idx, item in enumerate(self.items):
            if self.fail_after is not None and idx >= self.fail_after:
                raise TikTokScraperError('Simulated stream interruption')
            self.yielded_ids.append(item.video_id)
            yield item

    def enrich_video(self, video):
        return video


class TikTokModelTests(TestCase):
    """Pruebas unitarias de modelos e integración con BaseModel (borrado lógico)."""

    def test_video_defaults_and_logical_delete_and_restore(self):
        video = TikTokVideo.objects.create(
            video_id='7400000000000000001',
            account_username='@ElVecinoCom011',
            description='Primera línea del video\nSegunda línea',
            video_url='https://www.tiktok.com/@elvecinocom011/video/7400000000000000001',
        )

        self.assertEqual(video.account_username, 'elvecinocom011')
        self.assertEqual(video.author_handle, '@elvecinocom011')
        self.assertEqual(video.embed_url, 'https://www.tiktok.com/embed/v2/7400000000000000001')
        self.assertEqual(video.title, 'Primera línea del video')

        video.mark_unavailable(reason='reported_by_frontend', increment_report=True)
        self.assertFalse(TikTokVideo.objects.filter(pk=video.pk).exists())
        deleted_obj = TikTokVideo.all_objects.get(pk=video.pk)
        self.assertTrue(deleted_obj.is_deleted)
        self.assertIsNotNone(deleted_obj.deleted_at)
        self.assertEqual(deleted_obj.unavailable_reason, 'reported_by_frontend')
        self.assertEqual(deleted_obj.unavailable_reports_count, 1)

        deleted_obj.restore_video()
        self.assertTrue(TikTokVideo.objects.filter(pk=video.pk).exists())
        restored = TikTokVideo.objects.get(pk=video.pk)
        self.assertFalse(restored.is_deleted)
        self.assertEqual(restored.unavailable_reason, '')


class TikTokSchemasAndBackendTests(TestCase):
    """Pruebas de normalización de JSON TikTok, yt-dlp y paginación perezosa."""

    def test_normalize_tiktok_item_and_ytdlp_entry(self):
        raw = {
            'id': '7411111111111111111',
            'desc': 'Oferta Relámpago\nNevera Samsung',
            'createTime': 1730000000,
            'isPinnedItem': True,
            'author': {
                'uniqueId': 'elvecinocom011',
                'nickname': 'El Vecino Oficial',
                'avatarLarger': 'https://cdn.example.com/avatar.jpg',
            },
            'video': {
                'duration': 32,
                'originCover': 'https://cdn.example.com/cover.jpg',
                'dynamicCover': 'https://cdn.example.com/dynamic.webp',
            },
            'statsV2': {
                'playCount': '1520',
                'diggCount': '95',
                'commentCount': '12',
                'shareCount': '4',
                'collectCount': '7',
            },
        }
        v1 = normalize_tiktok_item(raw, 'elvecinocom011')
        self.assertIsNotNone(v1)
        self.assertEqual(v1.video_id, '7411111111111111111')
        self.assertEqual(v1.views_count, 1520)
        self.assertTrue(v1.is_pinned)
        self.assertEqual(v1.title, 'Oferta Relámpago')

        yt_entry = {
            'id': '7422222222222222222',
            'title': 'Lavadora LG Demo',
            'description': 'Lavadora LG Demo completa',
            'url': 'https://www.tiktok.com/@elvecinocom011/video/7422222222222222222',
            'thumbnails': [{'url': 'https://cdn.example.com/yt_cover.jpg'}],
            'duration': 45,
            'view_count': 800,
            'like_count': 40,
            'timestamp': 1731000000,
            'uploader': 'elvecinocom011',
        }
        v2 = normalize_ytdlp_entry(yt_entry, 'elvecinocom011')
        self.assertIsNotNone(v2)
        self.assertEqual(v2.thumbnail_url, 'https://cdn.example.com/yt_cover.jpg')
        self.assertEqual(v2.views_count, 800)

        # Fallback Snowflake timestamp cuando no viene createTime ni timestamp
        snowflake_entry = {
            'id': '7412345678901234567',
            'title': 'Sin timestamp explícito',
            'url': 'https://www.tiktok.com/@elvecinocom011/video/7412345678901234567',
        }
        v3 = normalize_ytdlp_entry(snowflake_entry, 'elvecinocom011')
        self.assertIsNotNone(v3.published_at)
        self.assertGreaterEqual(v3.published_at.year, 2024)

    def test_http_rehydration_lazy_pagination_stops_before_next_page(self):
        universal_payload = {
            '__DEFAULT_SCOPE__': {
                'webapp.user-detail': {
                    'userInfo': {
                        'user': {'secUid': 'MS4wLjABAAAA_TEST_SECUID'},
                        'stats': {'videoCount': 10},
                    },
                    'itemList': [
                        {'id': '9003', 'desc': 'Video 3', 'createTime': 1730000300},
                    ],
                }
            }
        }
        html = (
            '<html><body><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
            + json.dumps(universal_payload)
            + '</script></body></html>'
        )
        backend = HttpRehydrationTikTokBackend()
        calls = []

        def fake_fetch(url, headers):
            calls.append(url)
            if 'api/post/item_list' in url:
                return 200, json.dumps({
                    'itemList': [{'id': '9002', 'desc': 'Video 2', 'createTime': 1730000200}],
                    'hasMore': True,
                    'cursor': 'cursor_2',
                })
            return 200, html

        with patch.object(backend, '_fetch_text', side_effect=fake_fetch):
            gen = backend.iter_profile_videos('https://www.tiktok.com/@elvecinocom011', 'elvecinocom011')
            first = next(gen)
            self.assertEqual(first.video_id, '9003')
            # Al detenerse tras el primer item embebido, NO debe llamar a /api/post/item_list/
            gen.close()

        self.assertEqual(len(calls), 1)
        self.assertNotIn('api/post/item_list', calls[0])

    def test_composite_backend_falls_back_when_first_fails(self):
        class FailingBackend(BaseTikTokScraperBackend):
            strategy_name = 'failing'

            def iter_profile_videos(self, profile_url, username):
                raise TikTokScraperError('Blocked')
                yield  # pragma: no cover

        ok_backend = _FakeLazyBackend([_make_scraped('5001')])
        composite = CompositeTikTokBackend(backends=[FailingBackend(), ok_backend])
        items = list(composite.iter_profile_videos('https://www.tiktok.com/@elvecinocom011', 'elvecinocom011'))
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0].video_id, '5001')
        self.assertEqual(composite.active_strategy, 'fake_lazy')


class TikTokIncrementalSyncAndSchedulerTests(TestCase):
    """Pruebas del servicio de sincronización incremental y programador cada 12 horas."""

    def test_initial_scrape_and_incremental_early_stop(self):
        # 1. Primer scrapeo: BD vacía -> guarda todos los videos
        initial_items = [
            _make_scraped('1003', hours_ago=3),
            _make_scraped('1002', hours_ago=6),
            _make_scraped('1001', hours_ago=9),
        ]
        backend_1 = _FakeLazyBackend(initial_items)
        res_1 = sync_tiktok_videos(backend=backend_1)

        self.assertEqual(res_1['status'], TikTokScrapeRun.STATUS_SUCCESS)
        self.assertEqual(res_1['new_videos_count'], 3)
        self.assertFalse(res_1['stopped_early'])
        self.assertEqual(TikTokVideo.objects.count(), 3)

        # 2. Segundo scrapeo: llegaron 2 videos nuevos (1005, 1004) y luego está 1003 que ya existe.
        #    Debe guardar 1005 y 1004 y DETENERSE en 1003 sin consumir 1002 ni 1001.
        second_items = [
            _make_scraped('1005', hours_ago=1),
            _make_scraped('1004', hours_ago=2),
            _make_scraped('1003', hours_ago=3, views=999),
            _make_scraped('1002', hours_ago=6),
            _make_scraped('1001', hours_ago=9),
        ]
        backend_2 = _FakeLazyBackend(second_items)
        res_2 = sync_tiktok_videos(backend=backend_2)

        self.assertEqual(res_2['status'], TikTokScrapeRun.STATUS_SUCCESS)
        self.assertEqual(res_2['new_videos_count'], 2)
        self.assertEqual(res_2['existing_videos_skipped'], 1)
        self.assertTrue(res_2['stopped_early'])
        self.assertEqual(res_2['stopped_at_video_id'], '1003')
        self.assertEqual(backend_2.yielded_ids, ['1005', '1004', '1003'])
        self.assertEqual(TikTokVideo.objects.count(), 5)

    def test_pinned_existing_video_does_not_cause_premature_stop(self):
        # Guardar video antiguo fijado y un video normal en BD
        TikTokVideo.objects.create(
            video_id='2001',
            account_username='elvecinocom011',
            video_url='https://www.tiktok.com/@elvecinocom011/video/2001',
            is_pinned=True,
            published_at=timezone.now() - datetime.timedelta(days=30),
        )
        TikTokVideo.objects.create(
            video_id='2002',
            account_username='elvecinocom011',
            video_url='https://www.tiktok.com/@elvecinocom011/video/2002',
            is_pinned=False,
            published_at=timezone.now() - datetime.timedelta(hours=12),
        )

        feed = [
            _make_scraped('2001', hours_ago=720, is_pinned=True),   # Fijado arriba (ya en BD)
            _make_scraped('2003', hours_ago=2, is_pinned=False),    # Nuevo video
            _make_scraped('2002', hours_ago=12, is_pinned=False),   # Existente no fijado -> detener aquí
            _make_scraped('2000', hours_ago=900, is_pinned=False),  # No debe inspeccionarse
        ]
        backend = _FakeLazyBackend(feed)
        res = sync_tiktok_videos(backend=backend)

        self.assertEqual(res['new_videos_count'], 1)
        self.assertTrue(res['stopped_early'])
        self.assertEqual(res['stopped_at_video_id'], '2002')
        self.assertEqual(backend.yielded_ids, ['2001', '2003', '2002'])
        self.assertTrue(TikTokVideo.objects.filter(video_id='2003').exists())

    def test_soft_deleted_video_is_not_resurrected_during_incremental_sync(self):
        old_video = TikTokVideo.objects.create(
            video_id='3001',
            account_username='elvecinocom011',
            video_url='https://www.tiktok.com/@elvecinocom011/video/3001',
            published_at=timezone.now() - datetime.timedelta(hours=20),
        )
        old_video.mark_unavailable('manual_hide')

        feed = [
            _make_scraped('3002', hours_ago=1),
            _make_scraped('3001', hours_ago=20),
        ]
        backend = _FakeLazyBackend(feed)
        res = sync_tiktok_videos(backend=backend)

        self.assertEqual(res['new_videos_count'], 1)
        self.assertTrue(res['stopped_early'])
        self.assertEqual(res['stopped_at_video_id'], '3001')
        self.assertFalse(TikTokVideo.objects.filter(video_id='3001').exists())
        self.assertTrue(TikTokVideo.all_objects.get(video_id='3001').is_deleted)

    def test_12_hour_scheduler_delay_computation(self):
        interval_12h = 12 * 3600
        # Sin ejecuciones previas -> ejecutar de inmediato (0s)
        self.assertEqual(_compute_initial_delay_seconds(interval_12h), 0)

        # Ejecución hace 2 horas -> esperar ~10 horas
        run = TikTokScrapeRun.objects.create(
            account_username='elvecinocom011',
            profile_url='https://www.tiktok.com/@elvecinocom011',
            status=TikTokScrapeRun.STATUS_SUCCESS,
            started_at=timezone.now() - datetime.timedelta(hours=2),
        )
        delay = _compute_initial_delay_seconds(interval_12h)
        self.assertGreater(delay, 9 * 3600)
        self.assertLessEqual(delay, 10 * 3600)

        # Ejecución hace 13 horas -> ejecutar de inmediato (0s)
        run.started_at = timezone.now() - datetime.timedelta(hours=13)
        run.save(update_fields=['started_at'])
        self.assertEqual(_compute_initial_delay_seconds(interval_12h), 0)

        info = get_sync_schedule_info('elvecinocom011')
        self.assertEqual(info['interval_hours'], 12.0)
        self.assertIsNotNone(info['last_run'])
        self.assertIsNotNone(info['next_scheduled_at'])

    def test_management_command_sync_tiktok(self):
        out = io.StringIO()
        with patch(
            'apps.tiktok.services.sync_service.CompositeTikTokBackend',
            return_value=_FakeLazyBackend([_make_scraped('7701')]),
        ):
            call_command('sync_tiktok', stdout=out)
        self.assertIn('Videos nuevos guardados: 1', out.getvalue())
        self.assertTrue(TikTokVideo.objects.filter(video_id='7701').exists())


class TikTokAvailabilityCheckerTests(TestCase):
    """Pruebas de detección de videos eliminados vs errores transitorios."""

    def test_availability_checker_responses(self):
        checker = TikTokAvailabilityChecker()
        url = 'https://www.tiktok.com/@elvecinocom011/video/7400000000000000999'

        with patch.object(
            checker,
            '_http_get',
            return_value={
                'status': 200,
                'body': json.dumps({
                    'title': 'Demo TV',
                    'author_name': 'El Vecino',
                    'thumbnail_url': 'https://cdn.example.com/t.jpg',
                }),
            },
        ):
            res_ok = checker.check_video(url)
            self.assertTrue(res_ok.is_available)

        with patch.object(checker, '_http_get', return_value={'status': 404, 'body': ''}):
            res_404 = checker.check_video(url)
            self.assertFalse(res_404.is_available)
            self.assertEqual(res_404.reason, 'tiktok_404_not_found')

        with patch.object(checker, '_http_get', return_value={'status': 400, 'body': '{"code":400}'}):
            res_400 = checker.check_video(url)
            self.assertFalse(res_400.is_available)

        with patch.object(checker, '_http_get', return_value={'status': 429, 'body': 'Rate limit'}):
            res_429 = checker.check_video(url)
            self.assertIsNone(res_429.is_available)

        # HTML __UNIVERSAL_DATA_FOR_REHYDRATION__ indicando video eliminado (statusCode=10204)
        deleted_html = (
            '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
            + json.dumps({
                '__DEFAULT_SCOPE__': {
                    'webapp.video-detail': {
                        'statusCode': 10204,
                        'statusMsg': "item doesn't exist",
                    }
                }
            })
            + '</script>'
        )
        with patch.object(checker, '_http_get', return_value={'status': 200, 'body': deleted_html}):
            res_10204 = checker.check_video(url)
            self.assertFalse(res_10204.is_available)
            self.assertIn('10204', res_10204.reason)

        # HTML __UNIVERSAL_DATA_FOR_REHYDRATION__ indicando video activo (statusCode=0)
        active_html = (
            '<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
            + json.dumps({
                '__DEFAULT_SCOPE__': {
                    'webapp.video-detail': {
                        'statusCode': 0,
                        'statusMsg': '',
                        'itemInfo': {
                            'itemStruct': {
                                'id': '7400000000000000999',
                                'desc': 'Promo TV',
                                'author': {
                                    'uniqueId': 'elvecinocom011',
                                    'nickname': 'Comercializadora El Vecino',
                                },
                                'video': {'originCover': 'https://cdn.example.com/fresh.jpg'},
                                'stats': {'playCount': 123},
                            }
                        },
                    }
                }
            })
            + '</script>'
        )
        with patch.object(checker, '_http_get', return_value={'status': 200, 'body': active_html}):
            res_html_ok = checker.check_video(url)
            self.assertTrue(res_html_ok.is_available)
            self.assertIn('itemStruct', res_html_ok.metadata)

    def test_verify_stored_videos_soft_deletes_only_confirmed_unavailable(self):
        v_alive = TikTokVideo.objects.create(
            video_id='8001',
            account_username='elvecinocom011',
            video_url='https://www.tiktok.com/@elvecinocom011/video/8001',
        )
        v_dead = TikTokVideo.objects.create(
            video_id='8002',
            account_username='elvecinocom011',
            video_url='https://www.tiktok.com/@elvecinocom011/video/8002',
        )
        v_transient = TikTokVideo.objects.create(
            video_id='8003',
            account_username='elvecinocom011',
            video_url='https://www.tiktok.com/@elvecinocom011/video/8003',
        )

        checker = TikTokAvailabilityChecker()

        def fake_http(url, accept='text/html,application/json'):
            if '8001' in url:
                return {'status': 200, 'body': json.dumps({'title': 'Ok', 'author_name': 'Vecino'})}
            if '8002' in url:
                return {'status': 404, 'body': ''}
            return {'status': 503, 'body': 'Unavailable'}

        with patch.object(checker, '_http_get', side_effect=fake_http):
            summary = verify_stored_videos(username='elvecinocom011', checker=checker)

        self.assertEqual(summary['checked_count'], 3)
        self.assertEqual(summary['available_count'], 1)
        self.assertEqual(summary['deleted_count'], 1)
        self.assertEqual(summary['inconclusive_count'], 1)
        self.assertEqual(summary['deleted_video_ids'], ['8002'])
        self.assertTrue(TikTokVideo.objects.filter(pk=v_alive.pk).exists())
        self.assertFalse(TikTokVideo.objects.filter(pk=v_dead.pk).exists())
        self.assertTrue(TikTokVideo.all_objects.get(pk=v_dead.pk).is_deleted)
        self.assertTrue(TikTokVideo.objects.filter(pk=v_transient.pk).exists())

    def test_verify_refreshes_thumbnail_when_video_is_still_active(self):
        v = TikTokVideo.objects.create(
            video_id='8004',
            account_username='elvecinocom011',
            video_url='https://www.tiktok.com/@elvecinocom011/video/8004',
            thumbnail_url='https://expired.cdn.example.com/old.jpg',
        )
        checker = TikTokAvailabilityChecker()
        with patch.object(
            checker,
            '_http_get',
            return_value={
                'status': 200,
                'body': json.dumps({
                    'title': 'Activo',
                    'author_name': 'El Vecino',
                    'thumbnail_url': 'https://fresh.cdn.example.com/new.jpg',
                }),
            },
        ):
            outcome = checker.verify_and_update_video(v)

        self.assertTrue(outcome['is_available'])
        self.assertFalse(outcome['deleted'])
        v.refresh_from_db()
        self.assertEqual(v.thumbnail_url, 'https://fresh.cdn.example.com/new.jpg')


class TikTokAPITests(APITestCase):
    """Pruebas de endpoints REST, paginación, borrado lógico, sync y Swagger."""

    def setUp(self):
        from apps.user.models import User
        self.admin = User.objects.create_user(
            username='tiktok-api-admin',
            email='tiktok-api-admin@example.com',
            password='TestPassword123!',
        )
        self.client.force_authenticate(self.admin)
        base_time = timezone.now()
        self.videos = []
        for idx in range(1, 16):
            v = TikTokVideo.objects.create(
                video_id=f'75000000000000000{idx:02d}',
                account_username='elvecinocom011',
                author_handle='@elvecinocom011',
                author_name='El Vecino',
                title=f'Oferta Producto #{idx}',
                description=f'Demostración producto {idx}',
                video_url=f'https://www.tiktok.com/@elvecinocom011/video/75000000000000000{idx:02d}',
                thumbnail_url=f'https://cdn.example.com/thumb_{idx}.jpg',
                views_count=idx * 100,
                published_at=base_time - datetime.timedelta(hours=16 - idx),
            )
            self.videos.append(v)
        self.newest_video = self.videos[-1]

    def test_list_videos_paginated_from_db_without_scraping(self):
        url = reverse('tiktok-videos-list')
        with patch('apps.tiktok.services.sync_service.sync_tiktok_videos') as mock_sync:
            resp_p1 = self.client.get(url, {'page': 1, 'page_size': 5})
            resp_p2 = self.client.get(url, {'page': 2, 'page_size': 5})
            mock_sync.assert_not_called()

        self.assertEqual(resp_p1.status_code, status.HTTP_200_OK)
        self.assertEqual(resp_p1.data['total_items'], 15)
        self.assertEqual(resp_p1.data['total_pages'], 3)
        self.assertEqual(resp_p1.data['current_page'], 1)
        self.assertEqual(resp_p1.data['page_size'], 5)
        self.assertEqual(len(resp_p1.data['results']), 5)
        self.assertEqual(resp_p1.data['results'][0]['video_id'], self.newest_video.video_id)
        self.assertEqual(resp_p2.data['current_page'], 2)
        self.assertEqual(len(resp_p2.data['results']), 5)

    def test_reels_alias_endpoint_paginated(self):
        url = reverse('tiktok-reels')
        resp = self.client.get(url, {'page': 1, 'page_size': 6})
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data['total_items'], 15)
        self.assertEqual(len(resp.data['results']), 6)
        first = resp.data['results'][0]
        self.assertIn('thumbnail', first)
        self.assertIn('author', first)
        self.assertIn('views', first)

    def test_frontend_report_unavailable_detail_and_collection_logical_delete(self):
        # 1. Reporte por detalle
        target_1 = self.videos[0]
        url_detail = reverse('tiktok-videos-report-unavailable-detail', kwargs={'pk': target_1.pk})
        resp = self.client.post(
            url_detail,
            {'reason': 'video_player_error', 'error_detail': '404 Media not found'},
            format='json',
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data['deleted'])
        self.assertTrue(resp.data['is_deleted'])
        self.assertFalse(TikTokVideo.objects.filter(pk=target_1.pk).exists())
        self.assertTrue(TikTokVideo.all_objects.get(pk=target_1.pk).is_deleted)

        # Idempotente si se vuelve a reportar
        resp_repeat = self.client.post(url_detail, {}, format='json')
        self.assertEqual(resp_repeat.status_code, status.HTTP_200_OK)
        self.assertTrue(resp_repeat.data['already_deleted'])

        # 2. Reporte en endpoint general por video_id / video_url
        target_2 = self.videos[1]
        url_general = reverse('tiktok-videos-report-unavailable')
        resp_2 = self.client.post(
            url_general,
            {'video_url': target_2.video_url, 'reason': 'embed_failed'},
            format='json',
        )
        self.assertEqual(resp_2.status_code, status.HTTP_200_OK)
        self.assertTrue(resp_2.data['deleted'])
        self.assertFalse(TikTokVideo.objects.filter(pk=target_2.pk).exists())

        # El listado paginado ahora solo devuelve 13 videos activos
        list_resp = self.client.get(reverse('tiktok-videos-list'))
        self.assertEqual(list_resp.data['total_items'], 13)

    def test_retrieve_with_verify_soft_deletes_when_calling_tiktok_errors(self):
        target = self.videos[2]
        url = reverse('tiktok-videos-detail', kwargs={'pk': target.pk})

        with patch.object(
            TikTokAvailabilityChecker,
            '_http_get',
            return_value={'status': 404, 'body': ''},
        ):
            resp = self.client.get(url, {'verify': 'true'})

        self.assertEqual(resp.status_code, status.HTTP_410_GONE)
        self.assertTrue(resp.data['deleted'])
        self.assertTrue(resp.data['is_deleted'])
        self.assertFalse(TikTokVideo.objects.filter(pk=target.pk).exists())

        # Siguiente GET normal devuelve 404 porque ya fue borrado lógicamente
        resp_after = self.client.get(url)
        self.assertEqual(resp_after.status_code, status.HTTP_404_NOT_FOUND)

    def test_verify_endpoint_soft_deletes_unavailable_video(self):
        target = self.videos[3]
        url = reverse('tiktok-videos-verify-video', kwargs={'pk': target.pk})

        with patch.object(
            TikTokAvailabilityChecker,
            '_http_get',
            return_value={'status': 400, 'body': '{"message": "Something went wrong"}'},
        ):
            resp = self.client.post(url)

        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertFalse(resp.data['is_available'])
        self.assertTrue(resp.data['deleted'])
        self.assertFalse(TikTokVideo.objects.filter(pk=target.pk).exists())

    def test_sync_and_sync_status_and_runs_and_restore_endpoints(self):
        sync_url = reverse('tiktok-videos-sync')
        with patch(
            'apps.tiktok.services.sync_service.CompositeTikTokBackend',
            return_value=_FakeLazyBackend([
                _make_scraped('7600000000000000001', hours_ago=0),
                _make_scraped(self.newest_video.video_id, hours_ago=1),
            ]),
        ):
            sync_resp = self.client.post(sync_url, {}, format='json')

        self.assertEqual(sync_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(sync_resp.data['new_videos_count'], 1)
        self.assertFalse(sync_resp.data['stopped_early'])

        status_resp = self.client.get(reverse('tiktok-videos-sync-status'))
        self.assertEqual(status_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(status_resp.data['interval_hours'], 12.0)
        self.assertEqual(status_resp.data['active_videos_count'], 16)

        runs_resp = self.client.get(reverse('tiktok-runs-list'))
        self.assertEqual(runs_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(runs_resp.data['total_items'], 1)

        # Delete & Restore via BaseViewSet / custom restore
        del_resp = self.client.delete(reverse('tiktok-videos-detail', kwargs={'pk': self.newest_video.pk}))
        self.assertEqual(del_resp.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(TikTokVideo.objects.filter(pk=self.newest_video.pk).exists())

        restore_resp = self.client.post(
            reverse('tiktok-videos-restore', kwargs={'pk': self.newest_video.pk})
        )
        self.assertEqual(restore_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(TikTokVideo.objects.filter(pk=self.newest_video.pk).exists())

    def test_swagger_schema_for_tiktok_endpoints_generates_cleanly(self):
        from drf_yasg import openapi
        from drf_yasg.generators import OpenAPISchemaGenerator
        from django.urls import include, path

        tiktok_urlconf = [path('api/tiktok/', include('apps.tiktok.api.routers'))]
        generator = OpenAPISchemaGenerator(
            info=openapi.Info(title='TikTok Test API', default_version='v1'),
            patterns=tiktok_urlconf,
        )
        schema = generator.get_schema(public=True)
        paths = list(schema.paths.keys())
        self.assertIn('/videos/', paths)
        self.assertIn('/reels/', paths)
        self.assertIn('/videos/sync/', paths)
        self.assertIn('/videos/report-unavailable/', paths)

    def test_ytdlp_backend_lazy_iteration_stops_early(self):
        import sys
        import types
        from apps.tiktok.services.scraper_backends import YtDlpTikTokBackend

        fake_entries = [
            {'id': '8802', 'title': 'Nuevo', 'url': 'https://www.tiktok.com/@elvecinocom011/video/8802'},
            {'id': '8801', 'title': 'Viejo', 'url': 'https://www.tiktok.com/@elvecinocom011/video/8801'},
        ]
        consumed = []

        def lazy_gen():
            for e in fake_entries:
                consumed.append(e['id'])
                yield e

        class FakeYDL:
            def __init__(self, opts):
                self.opts = opts

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def extract_info(self, url, download=False):
                return {'entries': lazy_gen()}

        fake_ytdlp = types.ModuleType('yt_dlp')
        fake_ytdlp.YoutubeDL = FakeYDL

        with patch.dict(sys.modules, {'yt_dlp': fake_ytdlp}):
            backend = YtDlpTikTokBackend()
            self.assertTrue(backend.is_available())
            gen = backend.iter_profile_videos('https://www.tiktok.com/@elvecinocom011', 'elvecinocom011')
            first = next(gen)
            self.assertEqual(first.video_id, '8802')
            gen.close()

        self.assertEqual(consumed, ['8802'])

    def test_enrich_video_fills_fallback_title_via_oembed(self):
        video = ScrapedTikTokVideo(
            video_id='8803',
            account_username='elvecinocom011',
            author_name='elvecinocom011',
            thumbnail_url='https://cdn.example.com/thumb.jpg',
            video_url='https://www.tiktok.com/@elvecinocom011/video/8803',
        )
        self.assertTrue(video.title.startswith('Video TikTok '))
        backend = HttpRehydrationTikTokBackend()
        with patch(
            'apps.tiktok.services.scraper_backends.http_get_text',
            return_value=(
                200,
                json.dumps({
                    'title': 'Lavadora Samsung Inverter en Promo!',
                    'author_name': 'Comercializadora El Vecino',
                    'thumbnail_url': 'https://cdn.example.com/thumb.jpg',
                }),
            ),
        ):
            enriched = backend.enrich_video(video)

        self.assertEqual(enriched.title, 'Lavadora Samsung Inverter en Promo!')
        self.assertEqual(enriched.description, 'Lavadora Samsung Inverter en Promo!')
        self.assertEqual(enriched.author_name, 'Comercializadora El Vecino')
