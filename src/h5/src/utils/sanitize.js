/**
 * I5: 富文本 XSS 净化
 * 
 * 用于 v-html 渲染前的 HTML 净化。
 * 不依赖第三方库，使用 DOMParser + 白名单策略。
 * 
 * 允许的标签：p, br, div, span, strong, b, em, i, u, s, a, img, ul, ol, li, 
 *              h1-h6, blockquote, code, pre, table, thead, tbody, tr, td, th
 * 允许的属性：href, src, alt, title, class, style（仅允许特定 CSS 属性）
 */

const ALLOWED_TAGS = new Set([
  'p', 'br', 'div', 'span', 'strong', 'b', 'em', 'i', 'u', 's',
  'a', 'img', 'ul', 'ol', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'blockquote', 'code', 'pre', 'table', 'thead', 'tbody', 'tr', 'td', 'th',
  'hr', 'sub', 'sup'
]);

const ALLOWED_ATTRS = new Set([
  'href', 'src', 'alt', 'title', 'class', 'target', 'rel',
  'width', 'height', 'align', 'colspan', 'rowspan'
]);

// 允许的 CSS 属性（style 属性内）
const ALLOWED_CSS = new Set([
  'color', 'background-color', 'font-size', 'font-weight', 'font-style',
  'text-align', 'text-decoration', 'line-height', 'margin', 'padding',
  'border', 'width', 'height', 'max-width', 'max-height'
]);

/**
 * 净化 HTML 字符串
 * @param {string} html - 原始 HTML
 * @returns {string} 净化后的 HTML
 */
export function sanitizeHtml(html) {
  if (!html || typeof html !== 'string') return '';
  
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');
    
    // 递归净化节点
    function cleanNode(node) {
      // 元素节点
      if (node.nodeType === Node.ELEMENT_NODE) {
        const tagName = node.tagName.toLowerCase();
        
        // 移除不允许的标签（但保留子节点内容）
        if (!ALLOWED_TAGS.has(tagName)) {
          const parent = node.parentNode;
          if (parent) {
            while (node.firstChild) {
              parent.insertBefore(node.firstChild, node);
            }
            parent.removeChild(node);
          }
          return;
        }
        
        // 移除危险属性
        const attrs = Array.from(node.attributes);
        for (const attr of attrs) {
          const attrName = attr.name.toLowerCase();
          if (!ALLOWED_ATTRS.has(attrName)) {
            node.removeAttribute(attr.name);
          } else if (attrName === 'style') {
            // 净化 style 属性
            node.setAttribute('style', sanitizeStyle(attr.value));
          } else if (attrName === 'href' || attrName === 'src') {
            // 净化 URL
            const cleanUrl = sanitizeUrl(attr.value);
            if (cleanUrl) {
              node.setAttribute(attr.name, cleanUrl);
            } else {
              node.removeAttribute(attr.name);
            }
          }
        }
        
        // 递归处理子节点
        Array.from(node.childNodes).forEach(cleanNode);
      }
      // 注释节点：移除
      else if (node.nodeType === Node.COMMENT_NODE) {
        node.parentNode?.removeChild(node);
      }
    }
    
    Array.from(doc.body.childNodes).forEach(cleanNode);
    return doc.body.innerHTML;
  } catch (e) {
    // 解析失败时返回纯文本
    return escapeHtml(html);
  }
}

/**
 * 净化 style 属性值
 */
function sanitizeStyle(styleValue) {
  if (!styleValue) return '';
  return styleValue
    .split(';')
    .map(rule => rule.trim())
    .filter(rule => {
      const prop = rule.split(':')[0]?.trim().toLowerCase();
      return prop && ALLOWED_CSS.has(prop);
    })
    .join('; ');
}

/**
 * 净化 URL（仅允许 http, https, mailto, tel）
 */
function sanitizeUrl(url) {
  if (!url) return '';
  try {
    const parsed = new URL(url, window.location.origin);
    const allowedProtocols = ['http:', 'https:', 'mailto:', 'tel:'];
    if (allowedProtocols.includes(parsed.protocol)) {
      return parsed.href;
    }
  } catch (e) {
    // 相对路径
    if (url.startsWith('/') && !url.startsWith('//')) {
      return url;
    }
  }
  return '';
}

/**
 * HTML 实体编码（用于纯文本输出）
 */
function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}
