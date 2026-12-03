// @ts-check

/**
 * ```mermaid のコードブロックを <pre class="mermaid"> に置き換える remark プラグイン。
 * expressive-code は rehype の段階で動くので、ここで先に HTML にしておけば
 * コードブロックとしては扱われない。描画はブラウザ側(BlogPost.astro)で行う。
 */

/** @param {string} text */
const escapeHtml = (text) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * @param {any} node
 * @returns {void}
 */
function transform(node) {
  if (!Array.isArray(node.children)) return;
  node.children = node.children.map((/** @type {any} */ child) => {
    if (child.type === "code" && child.lang === "mermaid") {
      return {
        type: "html",
        value: `<pre class="mermaid">${escapeHtml(child.value)}</pre>`,
      };
    }
    transform(child);
    return child;
  });
}

export default function remarkMermaid() {
  return transform;
}
