// The printable tag is its own artefact: always white with black ink, so it scans from paper in either theme.
const INK = '#0b0c0d';

export async function drawPlacard(link: string, publicId: string): Promise<string> {
  const { toCanvas } = await import('qrcode');
  const code = document.createElement('canvas');
  await toCanvas(code, link, { errorCorrectionLevel: 'M', margin: 2, width: 480, color: { dark: INK, light: '#ffffff' } });

  const tag = document.createElement('canvas');
  tag.width = 600;
  tag.height = 780;
  const ctx = tag.getContext('2d');
  if (!ctx) throw new Error('Canvas is unavailable');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, tag.width, tag.height);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.setLineDash([14, 10]);
  ctx.strokeRect(18, 18, tag.width - 36, tag.height - 36);
  ctx.beginPath();
  ctx.setLineDash([]);
  ctx.arc(300, 62, 14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = "600 38px 'Barlow SC', sans-serif";
  ctx.fillText('NITW CIVIC GRID', 300, 136);
  ctx.drawImage(code, 60, 158);
  ctx.font = '700 30px ui-monospace, Menlo, monospace';
  ctx.fillText(publicId, 300, 690, 530);
  ctx.font = "500 26px 'Barlow SC', sans-serif";
  ctx.fillText('Scan to track this repair', 300, 730);
  return tag.toDataURL('image/png');
}
