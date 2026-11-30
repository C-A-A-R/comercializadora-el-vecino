import http.cookiejar
import urllib.error
import urllib.request
from typing import Dict, Optional, Tuple

from django.conf import settings

from apps.tiktok.services.exceptions import TikTokTransientError

DEFAULT_USER_AGENT = (
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) '
    'AppleWebKit/537.36 (KHTML, like Gecko) '
    'Chrome/132.0.0.0 Safari/537.36'
)


def get_scraper_timeout(default: int = 20) -> int:
    return int(getattr(settings, 'TIKTOK_SCRAPER_TIMEOUT', default) or default)


def build_cookie_opener() -> urllib.request.OpenerDirector:
    cookie_jar = http.cookiejar.CookieJar()
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cookie_jar))


def http_get_text(
    url: str,
    headers: Optional[Dict[str, str]] = None,
    timeout: Optional[int] = None,
    opener: Optional[urllib.request.OpenerDirector] = None,
    raise_on_transient_status: bool = False,
) -> Tuple[int, str]:
    """
    Ejecuta una petición HTTP GET reutilizable.
    Usa curl_cffi (suplantación TLS de navegador) si está disponible, o urllib.request como respaldo.
    """
    req_timeout = int(timeout or get_scraper_timeout())
    req_headers = {'User-Agent': DEFAULT_USER_AGENT}
    if headers:
        req_headers.update(headers)

    try:
        from curl_cffi import requests as curl_requests  # type: ignore

        response = curl_requests.get(
            url,
            headers=req_headers,
            impersonate='chrome',
            timeout=req_timeout,
        )
        status_code = int(response.status_code)
        if raise_on_transient_status and status_code in (403, 429, 500, 502, 503, 504):
            raise TikTokTransientError(
                f"TikTok respondió HTTP {status_code} al consultar {url}"
            )
        return status_code, response.text
    except ImportError:
        pass
    except TikTokTransientError:
        raise
    except Exception as exc:
        raise TikTokTransientError(f"Error HTTP (curl_cffi) consultando {url}: {exc}") from exc

    req = urllib.request.Request(url, headers=req_headers)
    try:
        if opener is not None:
            ctx_mgr = opener.open(req, timeout=req_timeout)
        else:
            ctx_mgr = urllib.request.urlopen(req, timeout=req_timeout)
        with ctx_mgr as resp:
            return int(resp.getcode()), resp.read().decode('utf-8', errors='replace')
    except urllib.error.HTTPError as err:
        body = ''
        try:
            body = err.read().decode('utf-8', errors='replace')
        except Exception:
            pass
        if raise_on_transient_status and err.code in (403, 429, 500, 502, 503, 504):
            raise TikTokTransientError(
                f"TikTok respondió HTTP {err.code} al consultar {url}"
            ) from err
        return int(err.code), body
    except (urllib.error.URLError, TimeoutError) as exc:
        raise TikTokTransientError(f"Error de red consultando {url}: {exc}") from exc
