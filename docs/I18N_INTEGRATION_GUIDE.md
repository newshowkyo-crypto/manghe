# H5 页面 i18n 集成指南

## 目标
为未使用 i18n 的 H5 页面添加五语支持，替换硬编码中文文本。

## 步骤

### 1. 在语言文件中添加键

在 `src/h5/src/locales/` 的 5 个语言文件中添加新键（保持键对齐）：

```json
// zh-CN.json
{
  "pageName": {
    "title": "页面标题",
    "button": "按钮文本"
  }
}

// zh-TW.json
{
  "pageName": {
    "title": "頁面標題",
    "button": "按鈕文本"
  }
}

// en-US.json
{
  "pageName": {
    "title": "Page Title",
    "button": "Button Text"
  }
}

// ja-JP.json
{
  "pageName": {
    "title": "ページタイトル",
    "button": "ボタンテキスト"
  }
}

// es-419.json
{
  "pageName": {
    "title": "Título de la página",
    "button": "Texto del botón"
  }
}
```

### 2. 在 Vue 组件中使用 i18n

```vue
<template>
  <div class="page">
    <van-nav-bar :title="$t('pageName.title')" left-arrow @click-left="$router.back()" />
    <van-button>{{ $t('pageName.button') }}</van-button>
  </div>
</template>

<script setup>
// 无需额外导入，$t 全局可用
</script>
```

### 3. 特殊处理

- **属性绑定**：`:title="$t('key')"`
- **插值**：`{{ $t('key', { name: userName }) }}`
- **复数**：`{{ $tc('key', count) }}`

## 注意事项

1. 保持五语键完全对齐
2. 不要添加空值
3. 使用现有键前先检查是否已存在
4. 页面命名使用小驼峰（如 `balance`、`address`）
5. 通用文本优先使用 `common` 分组

## 现有语言文件结构

```
zh-CN.json
├── common (通用)
├── app (应用)
├── nav (导航)
├── tabbar (标签栏)
├── ... (其他分组)
```
