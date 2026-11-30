class TikTokScraperError(Exception):
    """Error base para las operaciones del scraper de TikTok."""


class TikTokAccountBlockedError(TikTokScraperError):
    """Se lanza cuando TikTok bloquea o presenta un reto anti-bot al scraper."""


class TikTokTransientError(TikTokScraperError):
    """Error transitorio de red, timeout o rate limit (no implica que el video fue borrado)."""


class TikTokVideoUnavailableError(TikTokScraperError):
    """Indica de forma definitiva que el video fue eliminado, es privado o ya no existe en TikTok."""

    def __init__(self, message: str = 'El video ya no existe en TikTok.', reason: str = 'deleted_on_tiktok'):
        super().__init__(message)
        self.reason = reason
