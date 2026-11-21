/**
 * 自定义 PostCSS 插件：将 rpx 转换为 px
 * 设计宽度 750，1rpx = 0.5px at 375px viewport
 */

export default {
  postcssPlugin: 'postcss-rpx-to-px',
  Declaration(decl) {
    if (decl.value && decl.value.includes('rpx')) {
      decl.value = decl.value.replace(/(\d*\.?\d+)rpx/g, (match, num) => {
        const px = parseFloat(num) * 0.5;
        return px % 1 === 0 ? `${px}px` : `${px.toFixed(2)}px`;
      });
    }
  },
};
