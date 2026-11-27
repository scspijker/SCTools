// Preview the Markdown used by fleet reports and common header formatting.
// The copy and download actions use the original report string.
function escapeHtml(text) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return text.replace(/[&<>"']/g, (character) => entities[character]);
}

function safeLink(destination) {
  if (!/^(?:https?:\/\/|mailto:)/i.test(destination)) return null;
  try {
    return new URL(destination).href;
  } catch {
    return null;
  }
}

// Bound inline lookahead on long, incomplete Markdown while someone is typing.
const inlineTokens = /\\(?<escaped>[!-/:-@[\x5c-\x60{-~])|\x60(?<code>[^\x60]{1,512})\x60|(?<image>!)?\[(?<label>[^\[\]]{0,512})\]\((?<url>[^\s()]{1,2048})\)|\*\*(?<strong>[^*]{1,512})\*\*|__(?<bold>[^_]{1,512})__|\*(?<em>[^*]{1,512})\*|_(?<italic>[^_]{1,512})_|~~(?<strike>[^~]{1,512})~~/g;

function inline(text) {
  const parts = [];
  let last = 0;
  for (const token of text.matchAll(inlineTokens)) {
    parts.push(escapeHtml(text.slice(last, token.index)));
    const { escaped, code, image, label, url, strong, bold, em, italic, strike } = token.groups;
    if (escaped !== undefined) {
      parts.push(escapeHtml(escaped));
    } else if (code !== undefined) {
      parts.push("<code>" + escapeHtml(code) + "</code>");
    } else if (url !== undefined) {
      const href = image ? null : safeLink(url);
      parts.push(href
        ? '<a href="' + escapeHtml(href) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(label) + "</a>"
        : escapeHtml(label));
    } else {
      const body = strong ?? bold ?? em ?? italic ?? strike;
      if (body !== body.trim() || !body) {
        parts.push(escapeHtml(token[0]));
      } else {
        const tag = (strong ?? bold) !== undefined ? "strong" : strike !== undefined ? "del" : "em";
        parts.push("<" + tag + ">" + escapeHtml(body) + "</" + tag + ">");
      }
    }
    last = token.index + token[0].length;
  }
  parts.push(escapeHtml(text.slice(last)));
  return parts.join("");
}

export function renderPreview(markdown) {
  const html = [];
  let block = null;
  let fence = null;

  function closeBlock() {
    if (block === "pre") html.push("</code></pre>");
    else if (block) html.push("</" + block + ">");
    block = null;
  }

  for (const line of markdown.split(/\r\n?|\n/)) {
    const matchFence = line.match(/^ {0,3}(\x60{3,}|~{3,})(.*)$/);
    if (fence) {
      if (matchFence && matchFence[1][0] === fence[0] && matchFence[1].length >= fence.length && !matchFence[2].trim()) {
        closeBlock();
        fence = null;
      } else {
        html.push(escapeHtml(line) + "\n");
      }
      continue;
    }
    const title = line.match(/^ {0,3}(#{1,6})(?:[ \t]+|$)(.*)$/);
    const item = line.match(/^ {0,3}([-+*]|\d{1,9}[.)])[ \t]+(.*)$/);
    const quote = line.match(/^ {0,3}>[ \t]?(.*)$/);
    if (!line.trim()) {
      closeBlock();
    } else if (matchFence) {
      closeBlock();
      fence = matchFence[1];
      html.push("<pre><code>");
      block = "pre";
    } else if (title) {
      closeBlock();
      const tag = "h" + title[1].length;
      html.push("<" + tag + ">" + inline(title[2].replace(/[ \t]+#+[ \t]*$/, "")) + "</" + tag + ">");
    } else if (/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)) {
      closeBlock();
      html.push("<hr>");
    } else if (item) {
      const ordered = /^\d/.test(item[1]);
      const tag = ordered ? "ol" : "ul";
      if (block !== tag) {
        closeBlock();
        const start = ordered ? Number.parseInt(item[1], 10) : 1;
        html.push(start === 1 ? "<" + tag + ">" : '<ol start="' + start + '">');
        block = tag;
      }
      html.push("<li>" + inline(item[2]) + "</li>");
    } else if (quote) {
      if (block !== "blockquote") {
        closeBlock();
        html.push("<blockquote>");
        block = "blockquote";
      }
      html.push(inline(quote[1]) + "\n");
    } else {
      if (block !== "p") {
        closeBlock();
        html.push("<p>");
        block = "p";
      }
      html.push(inline(line) + "\n");
    }
  }
  closeBlock();
  return html.join("");
}
