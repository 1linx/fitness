/** Shrinks a photo in the browser. Drawing to a canvas also drops EXIF and GPS. */
export async function shrink(file: Blob, edge = 1280): Promise<ArrayBuffer> {
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.round(bitmap.width * scale);
	canvas.height = Math.round(bitmap.height * scale);
	canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	bitmap.close();
	const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
	if (!blob) throw new Error('Could not read that photo');
	return blob.arrayBuffer();
}
