/// <reference lib="dom" />
// These two functions are serialised with Function.prototype.toString() into the chat iframe,
// so they must stay self-contained: no imports, no references to outer variables.

export function sanitizeHtml(html: string): string {
	if (!html || typeof html !== 'string') return '';
	const allowed: Record<string, boolean> = { A: true, STRONG: true, EM: true, CODE: true, BR: true, OL: true, UL: true, LI: true };
	const template = document.createElement('template');
	template.innerHTML = html;
	const out = document.createElement('div');
	const copyChildren = (from: Node, to: Node) => {
		from.childNodes.forEach((node) => {
			if (node.nodeType === Node.TEXT_NODE) {
				to.appendChild(document.createTextNode(node.textContent || ''));
				return;
			}
			if (node.nodeType !== Node.ELEMENT_NODE) return;
			const el = node as Element;
			if (!allowed[el.tagName]) {
				copyChildren(el, to);
				return;
			}
			const clean = document.createElement(el.tagName.toLowerCase());
			if (el.tagName === 'A') {
				const href = el.getAttribute('href') || '';
				let ok = false;
				try {
					const parsed = new URL(href);
					ok = parsed.protocol === 'https:' || parsed.protocol === 'http:';
				} catch {
					ok = false;
				}
				if (!ok) {
					copyChildren(el, to);
					return;
				}
				clean.setAttribute('href', href);
				clean.setAttribute('target', '_blank');
				clean.setAttribute('rel', 'noopener noreferrer nofollow');
			}
			copyChildren(el, clean);
			to.appendChild(clean);
		});
	};
	copyChildren(template.content, out);
	return out.innerHTML;
}

export function markdownToHtml(input: string): string {
	if (!input) return '';
	let text = String(input)
		.replace(/&#x([0-9a-f]+);/gi, (_m, h) => {
			const c = parseInt(h, 16);
			return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '';
		})
		.replace(/&#(\d+);/g, (_m, d) => {
			const c = parseInt(d, 10);
			return c > 0 && c <= 0x10ffff ? String.fromCodePoint(c) : '';
		})
		.replace(/&apos;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&amp;/g, '&');

	const escape = (s: string) =>
		s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
	const safeUrl = (raw: string): string | null => {
		const url = raw.replace(/\s+/g, '');
		try {
			const parsed = new URL(/^https?:\/\//i.test(url) ? url : 'https://' + url);
			return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
		} catch {
			return null;
		}
	};

	// Pull links out first so * and _ inside URLs are never treated as formatting.
	const tokens: string[] = [];
	const hold = (html: string) => {
		tokens.push(html);
		return '\u0000' + (tokens.length - 1) + '\u0000';
	};
	text = text.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, (_m, label: string, href: string) => {
		const url = /^(javascript|data|vbscript):/i.test(href.trim()) ? null : safeUrl(href);
		return url ? hold('<a href="' + escape(url) + '">' + escape(label) + '</a>') : escape(label);
	});
	text = text.replace(/(^|\s)(https?:\/\/[^\s<]+[^\s<.,;:!?)\]])/g, (_m, lead: string, href: string) => {
		const url = safeUrl(href);
		return lead + (url ? hold('<a href="' + escape(url) + '">' + escape(href) + '</a>') : escape(href));
	});
	text = text.replace(/`([^`\n]+)`/g, (_m, code: string) => hold('<code>' + escape(code) + '</code>'));

	text = escape(text);
	text = text.replace(/\n{3,}/g, '\n\n');

	const lines = text.split('\n');
	const outLines: string[] = [];
	let listType: 'ol' | 'ul' | null = null;
	for (const line of lines) {
		const ol = line.match(/^\s*\d+\.\s+(.+)$/);
		const ul = line.match(/^\s*[*-]\s+(.+)$/);
		const kind = ol ? 'ol' : ul ? 'ul' : null;
		if (kind !== listType) {
			if (listType) outLines.push('</' + listType + '>');
			if (kind) outLines.push('<' + kind + '>');
			listType = kind;
		}
		if (kind) outLines.push('<li>' + (ol ? ol[1] : ul![1]) + '</li>');
		else outLines.push(line + '\n');
	}
	if (listType) outLines.push('</' + listType + '>');
	text = outLines.join('');

	text = text
		.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
		.replace(/(^|[\s(>])__([^_\n]+)__(?=$|[\s).,!?:;<])/g, '$1<strong>$2</strong>')
		.replace(/(^|[\s(>])\*([^*\n]+)\*(?=$|[\s).,!?:;<])/g, '$1<em>$2</em>')
		.replace(/(^|[\s(>])_([^_\n]+)_(?=$|[\s).,!?:;<])/g, '$1<em>$2</em>');

	text = text.replace(/\n$/, '').replace(/\n/g, '<br>').replace(/(<br>\s*){3,}/g, '<br><br>');
	text = text.replace(/\u0000(\d+)\u0000/g, (_m, i) => tokens[Number(i)] || '');
	return text;
}
