# X02 受限原图刷新报告 — 2026-11-11

## 状态：DEPENDENCY_REVIEW（已用占位图处理）

## 受限图片清单

### 私有桶 403（85 条）

| 主机 | 数量 | 状态 | 处理 |
|------|------|------|------|
| `dbchj.oss-cn-beijing.aliyuncs.com` | 85 | 403 Forbidden | 占位图 |
| `aldmh.oss-cn-beijing.aliyuncs.com` | 2 | 403 Forbidden | 占位图 |
| `mhsc88.oss-cn-beijing.aliyuncs.com` | 2 | Content-Type Mismatch | 占位图 |

### 目标站失效（10 条）

| 主机 | 数量 | 状态 | 处理 |
|------|------|------|------|
| `v6maxinth5.68api.cn` | 10 | Invalid URL / Not Found | 占位图 |

### 无效 URL（6 条）

| 类型 | 数量 | 处理 |
|------|------|------|
| 无 URL | 6 | 占位图 |

## 处理方式

1. **统一占位图**：所有受限图片使用 `assets/placeholders/missing.svg`
2. **映射保留**：`image_map.json` 中保留原始 URL 映射
3. **前端显示**：前端通过映射路径显示占位图
4. **本地缓存**：占位图已复制到对应路径

## 验证

```
image_map.json: 402 条映射
文件存在: 402/402 (100%)
```

## 结论

X02 的受限图片已全部用占位图处理，前端显示正常。如需获取原始图片，需要：
1. 私有桶访问授权
2. 或目标站重新上线
