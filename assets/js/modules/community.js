const FILE_LIMIT = 4;
const FILE_SIZE_LIMIT = 20 * 1024 * 1024;
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov']);

function isSupported(file) {
	const extension = file.name.split('.').pop()?.toLowerCase() || '';
	return file.type.startsWith('image/') && file.type !== 'image/svg+xml'
		|| IMAGE_EXTENSIONS.has(extension)
		|| VIDEO_TYPES.has(file.type)
		|| VIDEO_EXTENSIONS.has(extension);
}

function isVideo(file) {
	const extension = file.name.split('.').pop()?.toLowerCase() || '';
	return file.type.startsWith('video/') || VIDEO_EXTENSIONS.has(extension);
}

function clamp(value, min, max) {
	return Math.max(min, Math.min(max, value));
}

function makeIllustration(bitmap) {
	const scale = Math.min(1, 900 / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.round(bitmap.width * scale));
	canvas.height = Math.max(1, Math.round(bitmap.height * scale));
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) {
		bitmap.close();
		throw new Error('Your browser could not create the illustration preview.');
	}

	try {
		context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		const image = context.getImageData(0, 0, canvas.width, canvas.height);
		const { data, width, height } = image;
		const luminance = new Float32Array(width * height);
		for (let pixel = 0, offset = 0; pixel < luminance.length; pixel++, offset += 4) {
			luminance[pixel] = data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114;
		}

		const paper = [255, 239, 211];
		const ink = [92, 31, 10];
		for (let y = 1; y < height - 1; y++) {
			for (let x = 1; x < width - 1; x++) {
				const index = y * width + x;
				const gx = -luminance[index - width - 1] + luminance[index - width + 1]
					- 2 * luminance[index - 1] + 2 * luminance[index + 1]
					- luminance[index + width - 1] + luminance[index + width + 1];
				const gy = -luminance[index - width - 1] - 2 * luminance[index - width]
					- luminance[index - width + 1] + luminance[index + width - 1]
					+ 2 * luminance[index + width] + luminance[index + width + 1];
				const edge = clamp((Math.hypot(gx, gy) - 48) / 120, 0, 1);
				const shadow = clamp((112 - luminance[index]) / 112, 0, 1) * 0.72;
				const amount = Math.max(edge, shadow);
				const offset = index * 4;
				for (let channel = 0; channel < 3; channel++) {
					data[offset + channel] = Math.round(paper[channel] * (1 - amount) + ink[channel] * amount);
				}
				data[offset + 3] = 255;
			}
		}
		context.putImageData(image, 0, 0);
	} finally {
		bitmap.close();
	}

	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (blob) resolve(blob);
			else reject(new Error('Your browser could not save the illustration preview.'));
		}, 'image/webp', 0.9);
	});
}

function createCard(file, previewUrl, video) {
	const card = document.createElement('figure');
	card.className = 'moment-card';
	const media = document.createElement(video ? 'video' : 'img');
	media.src = previewUrl;
	if (video) {
		media.controls = true;
		media.preload = 'metadata';
		media.playsInline = true;
		media.setAttribute('aria-label', `Local video preview: ${file.name}`);
	} else {
		media.alt = `Illustration-style preview of ${file.name}`;
		media.loading = 'lazy';
	}
	const caption = document.createElement('figcaption');
	caption.textContent = video ? `${file.name} · video preview, original style` : file.name;
	card.append(media, caption);
	return card;
}

export function initCommunity() {
	const form = document.querySelector('[data-moment-form]');
	if (!form) return;

	const input = form.querySelector('[data-moment-files]');
	const selection = form.querySelector('[data-moment-selection]');
	const submit = form.querySelector('[data-moment-submit]');
	const status = form.querySelector('[data-moment-status]');
	const errorMessage = form.querySelector('[data-moment-error]');
	const gallery = document.querySelector('[data-moment-gallery]');
	if (!input || !selection || !submit || !status || !errorMessage || !gallery) return;

	let files = [];
	let previewUrls = [];

	input.addEventListener('change', () => {
		errorMessage.textContent = '';
		status.textContent = '';
		files = [...input.files];
		if (!files.length) {
			selection.textContent = 'No files selected yet.';
			submit.disabled = true;
			return;
		}
		const unsupported = files.find((file) => !isSupported(file));
		if (unsupported) {
			errorMessage.textContent = `${unsupported.name} is not a supported photo or video.`;
			files = [];
		} else if (files.length > FILE_LIMIT) {
			errorMessage.textContent = `Choose up to ${FILE_LIMIT} files at a time.`;
			files = [];
		} else {
			const oversized = files.find((file) => file.size > FILE_SIZE_LIMIT);
			if (oversized) {
				errorMessage.textContent = `${oversized.name} is larger than 20 MB.`;
				files = [];
			}
		}
		selection.textContent = files.length ? files.map((file) => file.name).join(', ') : 'No files selected yet.';
		submit.disabled = !files.length;
	});

	form.addEventListener('submit', async (event) => {
		event.preventDefault();
		if (!files.length) return;

		submit.disabled = true;
		form.setAttribute('aria-busy', 'true');
		errorMessage.textContent = '';
		status.textContent = 'Creating your local preview…';
		const nextCards = [];
		const nextUrls = [];

		try {
			for (const file of files) {
				if (isVideo(file)) {
					const url = URL.createObjectURL(file);
					nextUrls.push(url);
					nextCards.push(createCard(file, url, true));
					continue;
				}

				if (typeof createImageBitmap !== 'function') {
					throw new Error('This browser does not support local photo previews.');
				}
				const bitmap = await createImageBitmap(file);
				const blob = await makeIllustration(bitmap);
				const url = URL.createObjectURL(blob);
				nextUrls.push(url);
				nextCards.push(createCard(file, url, false));
			}

			previewUrls.forEach((url) => URL.revokeObjectURL(url));
			previewUrls = nextUrls;
			gallery.replaceChildren(...nextCards);
			const photos = files.filter((file) => !isVideo(file)).length;
			const clips = files.length - photos;
			status.textContent = `Preview ready: ${photos} illustrated photo${photos === 1 ? '' : 's'}${clips ? ` and ${clips} original video clip${clips === 1 ? '' : 's'}` : ''}. Nothing was uploaded or published.`;
		} catch (error) {
			nextUrls.forEach((url) => URL.revokeObjectURL(url));
			console.error('[PepperBee] Could not create moment preview:', error);
			errorMessage.textContent = error instanceof Error ? error.message : 'Could not create the preview. Please try another file.';
			status.textContent = '';
		} finally {
			submit.disabled = files.length === 0;
			form.removeAttribute('aria-busy');
		}
	});
}
