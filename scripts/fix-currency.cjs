#!/usr/bin/env node
// 批量修复硬编码货币符号
const fs = require('node:fs');
const path = require('node:path');

const SRC_DIR = 'E:/逆向/1/src/h5/src/views';

// 需要修复的文件和替换规则
const replacements = [
  // 简单替换：¥{{ ... }} → {{ $formatCurrency(...) }}
  {
    pattern: /¥\{\{ \(box\.price \/ 100\)\.toFixed\(2\) \}\}/g,
    replacement: '{{ $formatCurrency(box.price) }}',
  },
  {
    pattern: /¥\{\{ box\.price \}\}/g,
    replacement: '{{ $formatCurrency(box.price, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ \(goodsInfo\.price \/ 100\)\.toFixed\(2\) \}\}/g,
    replacement: '{{ $formatCurrency(goodsInfo.price) }}',
  },
  {
    pattern: /¥\{\{ goodsInfo\.price \}\}/g,
    replacement: '{{ $formatCurrency(goodsInfo.price, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ goodsInfo\.original_price \}\}/g,
    replacement: '{{ $formatCurrency(goodsInfo.original_price, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ orderInfo\.amount \}\}/g,
    replacement: '{{ $formatCurrency(orderInfo.amount, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ \(p\.prize_value \/ 100\)\.toFixed\(2\) \}\}/g,
    replacement: '{{ $formatCurrency(p.prize_value) }}',
  },
  {
    pattern: /¥\{\{ g\.price \}\}/g,
    replacement: '{{ $formatCurrency(g.price, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ item\.consumption \|\| 0 \}\}/g,
    replacement: '{{ $formatCurrency(item.consumption || 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ item\.income \|\| 0 \}\}/g,
    replacement: '{{ $formatCurrency(item.income || 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ \(box\.price \/ 100\)\.toFixed\(2\) \}\}/g,
    replacement: '{{ $formatCurrency(box.price) }}',
  },
  {
    pattern: /¥\{\{ item\.price \}\}/g,
    replacement: '{{ $formatCurrency(item.price, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ currentBox\.price \}\}/g,
    replacement: '{{ $formatCurrency(currentBox.price, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ balance\.balance \|\| 0 \}\}/g,
    replacement: '{{ $formatCurrency(balance.balance || 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ balance\.freeze_balance \|\| 0 \}\}/g,
    replacement: '{{ $formatCurrency(balance.freeze_balance || 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ pool\.amount \?\? 0 \}\}/g,
    replacement: '{{ $formatCurrency(pool.amount ?? 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ box\.price \}\}/g,
    replacement: '{{ $formatCurrency(box.price, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ \(g\.prize_value \/ 100\)\.toFixed\(2\) \}\}/g,
    replacement: '{{ $formatCurrency(g.prize_value) }}',
  },
  {
    pattern: /¥\{\{ totalPrice \}\}/g,
    replacement: '{{ $formatCurrency(totalPrice, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ lordInfo\.pool_value \?\? 0 \}\}/g,
    replacement: '{{ $formatCurrency(lordInfo.pool_value ?? 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ shippingFee \}\}/g,
    replacement: '{{ $formatCurrency(shippingFee, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ totalAmount \}\}/g,
    replacement: '{{ $formatCurrency(totalAmount, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ userInfo\.balance \|\| 0 \}\}/g,
    replacement: '{{ $formatCurrency(userInfo.balance || 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ balance\.total_recharge \|\| 0 \}\}/g,
    replacement: '{{ $formatCurrency(balance.total_recharge || 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ balance\.total_consume \|\| 0 \}\}/g,
    replacement: '{{ $formatCurrency(balance.total_consume || 0, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ Math\.abs\(item\.amount \|\| 0\) \}\}/g,
    replacement: '{{ $formatCurrency(Math.abs(item.amount || 0), { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ item\.amount \}\}/g,
    replacement: '{{ $formatCurrency(item.amount, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ detail\.amount \}\}/g,
    replacement: '{{ $formatCurrency(detail.amount, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ order\.amount \}\}/g,
    replacement: '{{ $formatCurrency(order.amount, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ order\.gift_amount \}\}/g,
    replacement: '{{ $formatCurrency(order.gift_amount, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ item\.value === 'custom' \? \$t\('rechargeIndex\.custom'\) : item\.value \}\}/g,
    replacement: '{{ item.value === \'custom\' ? $t(\'rechargeIndex.custom\') : $formatCurrency(item.value, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ finalAmount \}\}/g,
    replacement: '{{ $formatCurrency(finalAmount, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ giftAmount \}\}/g,
    replacement: '{{ $formatCurrency(giftAmount, { divideBy100: false }) }}',
  },
  {
    pattern: /¥\{\{ actualAmount \}\}/g,
    replacement: '{{ $formatCurrency(actualAmount, { divideBy100: false }) }}',
  },
]

function processFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8')
  let modified = false
  const changes = []

  for (const { pattern, replacement } of replacements) {
    if (pattern.test(content)) {
      content = content.replace(pattern, replacement)
      changes.push({ pattern: pattern.toString(), replacement })
      modified = true
    }
  }

  if (modified) {
    fs.writeFileSync(filePath, content, 'utf8')
    console.log(`✓ ${filePath}`)
    changes.forEach(c => console.log(`  ${c.pattern} → ${c.replacement}`))
    return true
  }
  return false
}

function walkDir(dir) {
  const files = fs.readdirSync(dir)
  let count = 0

  for (const file of files) {
    const filePath = path.join(dir, file)
    const stat = fs.statSync(filePath)

    if (stat.isDirectory()) {
      count += walkDir(filePath)
    } else if (file.endsWith('.vue')) {
      if (processFile(filePath)) {
        count++
      }
    }
  }

  return count
}

console.log('=== 批量修复硬编码货币符号 ===\n')
const total = walkDir(SRC_DIR)
console.log(`\n=== 修复完成: ${total} 个文件 ===`)
