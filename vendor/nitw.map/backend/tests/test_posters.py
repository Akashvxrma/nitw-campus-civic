import base64

import pytest

from app.posters import MAX_POSTER_BYTES, PosterError, decode_poster, sniff

JPEG = b'\xff\xd8\xff\xe0' + b'0' * 20
PNG = b'\x89PNG\r\n\x1a\n' + b'0' * 20
WEBP = b'RIFF\x00\x00\x00\x00WEBPVP8 ' + b'0' * 20
SVG = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'


def b64(data):
    return base64.b64encode(data).decode()


def test_sniff_accepts_only_three_raster_types():
    assert sniff(JPEG) == ('image/jpeg', 'jpg')
    assert sniff(PNG) == ('image/png', 'png')
    assert sniff(WEBP) == ('image/webp', 'webp')
    assert sniff(SVG) is None
    assert sniff(b'GIF89a') is None


def test_decode_poster_returns_bytes_and_type():
    assert decode_poster(b64(WEBP)) == (WEBP, 'image/webp', 'webp')


@pytest.mark.parametrize('value, message', [
    (b64(SVG), 'JPEG, PNG or WebP'),
    ('not base64!!', 'not a valid image upload'),
    (12, 'not a valid image upload'),
    (b64(JPEG + b'0' * MAX_POSTER_BYTES), '1.5 MB'),
])
def test_decode_poster_rejects(value, message):
    with pytest.raises(PosterError, match=message):
        decode_poster(value)
