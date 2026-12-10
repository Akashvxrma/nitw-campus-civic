import base64
import binascii

MAX_POSTER_BYTES = 1_500_000


class PosterError(ValueError):
    pass


def sniff(data):
    """Trust the bytes, never the name or declared type. SVG can carry script, so it never passes."""
    if data[:3] == b'\xff\xd8\xff':
        return 'image/jpeg', 'jpg'
    if data[:8] == b'\x89PNG\r\n\x1a\n':
        return 'image/png', 'png'
    if len(data) >= 12 and data[:4] == b'RIFF' and data[8:12] == b'WEBP':
        return 'image/webp', 'webp'
    return None


def decode_poster(value):
    if not isinstance(value, str):
        raise PosterError('the poster is not a valid image upload')
    if len(value) > MAX_POSTER_BYTES * 4 // 3 + 8:
        raise PosterError('the poster must be at most 1.5 MB')
    try:
        data = base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError):
        raise PosterError('the poster is not a valid image upload') from None
    if len(data) > MAX_POSTER_BYTES:
        raise PosterError('the poster must be at most 1.5 MB')
    kind = sniff(data)
    if kind is None:
        raise PosterError('the poster must be a JPEG, PNG or WebP image')
    return data, *kind
