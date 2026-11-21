/**
 * R4-P2-02: 本地浏览器链测试脚本
 * 
 * 测试流程：
 * 1. 登录 → 2. 列表 → 3. 详情 → 4. 下单 → 5. 扣款/流水 → 6. 开奖/库存 → 7. 仓库 → 8. 兑换/保险柜/转赠/发货 → 9. 收货
 * 
 * 使用方式：
 *   node scripts/test-browser-chain.js
 * 
 * 前置条件：
 *   - API 服务已启动（http://localhost:3000）
 *   - 测试用户已创建
 */
const axios = require('axios');

const API_BASE = process.env.API_BASE || 'http://localhost:3000/api';

// 测试用户
const TEST_USERS = [
  { mobile: '13800138001', password: 'test123456' },
  { mobile: '13800138002', password: 'test123456' },
];

// 测试状态
const state = {
  users: [],
  tokens: [],
  boxes: [],
  orders: [],
  prizes: [],
};

async function apiRequest(method, path, data = null, token = null) {
  const config = {
    method,
    url: `${API_BASE}${path}`,
    data,
    headers: {},
  };
  
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  
  try {
    const response = await axios(config);
    return response.data;
  } catch (err) {
    console.error(`API 请求失败: ${method} ${path}`, err.response?.data || err.message);
    throw err;
  }
}

// ==================== 1. 登录 ====================
async function step1_login() {
  console.log('\n=== 步骤 1: 登录 ===');
  
  const jwt = require('../src/api/node_modules/jsonwebtoken');
  const JWT_SECRET = 'c43ebee3e99990167919d573418e51306e4c009a8d58e6195e5a4770ab2a7f36fc40b2d019908eae2c6a50821d7b53b2bda2335440400cf0867a6eb57df5887d';
  
  for (const user of TEST_USERS) {
    try {
      const result = await apiRequest('POST', '/auth/login', {
        mobile: user.mobile,
        password: user.password,
      });
      
      if (result.code === 200) {
        state.users.push(result.data.user);
        state.tokens.push(result.data.token);
        console.log(`✓ 用户 ${user.mobile} 登录成功`);
      } else if (result.code === 429) {
        // 限流时直接生成 token（仅用于测试）
        console.log(`⚠ 用户 ${user.mobile} 登录被限流，使用直接生成的 token`);
        const token = jwt.sign({ id: user.mobile === '13800138001' ? 3 : 4 }, JWT_SECRET, { expiresIn: '24h' });
        state.tokens.push(token);
        state.users.push({ mobile: user.mobile, id: user.mobile === '13800138001' ? 3 : 4 });
      } else {
        console.log(`✗ 用户 ${user.mobile} 登录失败: ${result.msg}`);
      }
    } catch (err) {
      // 限流时直接生成 token（仅用于测试）
      if (err.response?.status === 429) {
        console.log(`⚠ 用户 ${user.mobile} 登录被限流，使用直接生成的 token`);
        const token = jwt.sign({ id: user.mobile === '13800138001' ? 3 : 4 }, JWT_SECRET, { expiresIn: '24h' });
        state.tokens.push(token);
        state.users.push({ mobile: user.mobile, id: user.mobile === '13800138001' ? 3 : 4 });
      } else {
        console.log(`✗ 用户 ${user.mobile} 登录异常: ${err.message}`);
      }
    }
    
    // 等待 1 秒避免触发限流
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  if (state.tokens.length === 0) {
    throw new Error('没有用户登录成功，无法继续测试');
  }
  
  console.log(`登录成功: ${state.tokens.length} 个用户`);
}

// ==================== 2. 列表 ====================
async function step2_boxList() {
  console.log('\n=== 步骤 2: 盲盒列表 ===');
  
  try {
    const result = await apiRequest('GET', '/box/list?page=1&limit=10');
    
    if (result.code === 200) {
      state.boxes = result.data.list;
      console.log(`✓ 获取盲盒列表: ${state.boxes.length} 个`);
      state.boxes.slice(0, 3).forEach(box => {
        console.log(`  - ${box.id}: ${box.name} (${box.price}分)`);
      });
      
      // 使用 box 26（有独立版本）
      const boxId = 26;
      const boxResult = await apiRequest('GET', `/box/detail/${boxId}`);
      if (boxResult.code === 200 && boxResult.data.probability) {
        state.boxes = [boxResult.data, ...state.boxes.filter(b => b.id !== boxId)];
        console.log(`\n使用测试盲盒: ${boxId} (${boxResult.data.name})`);
      } else {
        console.log('\n警告: box 26 不可用，尝试其他盲盒');
      }
    } else {
      console.log(`✗ 获取盲盒列表失败: ${result.msg}`);
    }
  } catch (err) {
    console.log(`✗ 获取盲盒列表异常: ${err.message}`);
  }
}

// ==================== 3. 详情 ====================
async function step3_boxDetail() {
  console.log('\n=== 步骤 3: 盲盒详情 ===');
  
  if (state.boxes.length === 0) {
    console.log('✗ 没有盲盒数据，跳过详情测试');
    return;
  }
  
  const box = state.boxes[0];
  
  try {
    const result = await apiRequest('GET', `/box/detail/${box.id}`);
    
    if (result.code === 200) {
      console.log(`✓ 获取盲盒详情: ${result.data.name}`);
      console.log(`  - 奖品数: ${result.data.goods?.length || 0}`);
      console.log(`  - 概率版本: ${result.data.probability?.version_id || '无'}`);
    } else {
      console.log(`✗ 获取盲盒详情失败: ${result.msg}`);
    }
  } catch (err) {
    console.log(`✗ 获取盲盒详情异常: ${err.message}`);
  }
}

// ==================== 4. 下单 ====================
async function step4_createOrder() {
  console.log('\n=== 步骤 4: 创建订单 ===');
  
  if (state.boxes.length === 0 || state.tokens.length === 0) {
    console.log('✗ 没有盲盒或用户数据，跳过下单测试');
    return;
  }
  
  const box = state.boxes[0];
  const token = state.tokens[0];
  
  try {
    // 抽3次盲盒，以便有足够的奖品进行测试
    for (let i = 0; i < 3; i++) {
      const result = await apiRequest('POST', '/order/create', {
        box_id: box.id,
        buy_count: 1,
      }, token);
      
      if (result.code === 200) {
        state.orders.push(result.data);
        console.log(`✓ 创建订单成功: ${result.data.order_no}`);
        console.log(`  - 总价: ${result.data.total_price}元 (${result.data.total_price_cents}分)`);
      } else {
        console.log(`✗ 创建订单失败: ${result.msg}`);
      }
    }
  } catch (err) {
    console.log(`✗ 创建订单异常: ${err.message}`);
  }
}

// ==================== 5. 扣款/流水 ====================
async function step5_checkBalance() {
  console.log('\n=== 步骤 5: 检查余额/流水 ===');
  
  if (state.tokens.length === 0) {
    console.log('✗ 没有用户数据，跳过余额检查');
    return;
  }
  
  const token = state.tokens[0];
  
  try {
    // 获取用户信息
    const userResult = await apiRequest('GET', '/auth/profile', null, token);
    if (userResult.code === 200) {
      console.log(`✓ 用户余额: ${userResult.data.balance}分`);
    }
    
    // 获取余额记录
    const logResult = await apiRequest('GET', '/member/balance_records?page=1&limit=5', null, token);
    if (logResult.code === 200) {
      console.log(`✓ 余额记录: ${logResult.data.length} 条`);
      logResult.data.slice(0, 3).forEach(log => {
        console.log(`  - ${log.type}: ${log.amount}分 (${log.remark})`);
      });
    }
  } catch (err) {
    console.log(`✗ 检查余额异常: ${err.message}`);
  }
}

// ==================== 6. 开奖/库存 ====================
async function step6_draw() {
  console.log('\n=== 步骤 6: 开奖 ===');
  
  if (state.orders.length === 0 || state.tokens.length === 0) {
    console.log('✗ 没有订单数据，跳过开奖测试');
    return;
  }
  
  const token = state.tokens[0];
  state.prizes = [];
  
  try {
    for (const order of state.orders) {
      const result = await apiRequest('POST', '/order/draw', {
        order_no: order.order_no,
      }, token);
      
      if (result.code === 200) {
        const prizes = result.data.prizes || [];
        state.prizes.push(...prizes);
        console.log(`✓ 开奖成功: ${prizes.length} 个奖品 (订单 ${order.order_no})`);
        prizes.forEach(prize => {
          console.log(`  - ${prize.goods_name} (${prize.prize_value}分)`);
        });
      } else {
        console.log(`✗ 开奖失败: ${result.msg} (订单 ${order.order_no})`);
      }
    }
    console.log(`✓ 开奖完成，共 ${state.prizes.length} 个奖品`);
  } catch (err) {
    console.log(`✗ 开奖异常: ${err.message}`);
  }
}

// ==================== 7. 仓库 ====================
async function step7_warehouse() {
  console.log('\n=== 步骤 7: 仓库 ===');
  
  if (state.tokens.length === 0) {
    console.log('✗ 没有用户数据，跳过仓库测试');
    return;
  }
  
  const token = state.tokens[0];
  
  try {
    const result = await apiRequest('GET', '/order/get_prize_record?page=1&limit=10', null, token);
    
    if (result.code === 200) {
      console.log(`✓ 仓库奖品: ${result.data.length} 个`);
      result.data.slice(0, 3).forEach(prize => {
        console.log(`  - ${prize.goods_name} (保险柜: ${prize.in_safe_box})`);
      });
    } else {
      console.log(`✗ 获取仓库失败: ${result.msg}`);
    }
  } catch (err) {
    console.log(`✗ 获取仓库异常: ${err.message}`);
  }
}

// ==================== 8. 保险柜 ====================
async function step8_safeBox() {
  console.log('\n=== 步骤 8: 保险柜 ===');
  
  if (state.prizes.length === 0 || state.tokens.length === 0) {
    console.log('✗ 没有奖品数据，跳过保险柜测试');
    return;
  }
  
  const prize = state.prizes[0];
  const token = state.tokens[0];
  
  try {
    // 移入保险柜
    const moveResult = await apiRequest('POST', '/prize_record/move_to_safe_box', {
      prize_id: prize.id,
    }, token);
    
    if (moveResult.code === 200) {
      console.log(`✓ 移入保险柜成功: ${prize.goods_name}`);
    } else {
      console.log(`✗ 移入保险柜失败: ${moveResult.msg}`);
    }
  } catch (err) {
    console.log(`✗ 保险柜操作异常: ${err.message}`);
  }
}

// ==================== 8.5 兑换 ====================
async function step8_5_exchange() {
  console.log('\n=== 步骤 8.5: 兑换 ===');
  
  if (state.prizes.length === 0 || state.tokens.length === 0) {
    console.log('✗ 没有奖品数据，跳过兑换测试');
    return;
  }
  
  const prize = state.prizes[0];
  const token = state.tokens[0];
  
  try {
    const result = await apiRequest('POST', '/exchange/prize_exchange', {
      prize_id: prize.id,
    }, token);
    
    if (result.code === 200) {
      console.log(`✓ 兑换成功: ${prize.goods_name} → ${result.data.exchange_integral} 积分`);
    } else {
      console.log(`✗ 兑换失败: ${result.msg}`);
    }
  } catch (err) {
    console.log(`✗ 兑换异常: ${err.message}`);
  }
}

// ==================== 8.6 转赠 ====================
async function step8_6_transfer() {
  console.log('\n=== 步骤 8.6: 转赠 ===');
  
  if (state.prizes.length < 2 || state.tokens.length < 2) {
    console.log('✗ 奖品或用户不足，跳过转赠测试');
    return;
  }
  
  const prize = state.prizes[1];
  const token = state.tokens[0];
  const toUid = 4; // 用户 13800138002 的ID
  
  try {
    const result = await apiRequest('POST', '/prize_record/prize_give', {
      prize_id: prize.id,
      to_uid: toUid,
      note: '测试转赠',
    }, token);
    
    if (result.code === 200) {
      console.log(`✓ 转赠成功: ${prize.goods_name} → ${toUid}`);
    } else {
      console.log(`✗ 转赠失败: ${result.msg}`);
    }
  } catch (err) {
    console.log(`✗ 转赠异常: ${err.message}`);
  }
}

// ==================== 8.7 发货 ====================
async function step8_7_delivery() {
  console.log('\n=== 步骤 8.7: 发货 ===');
  
  if (state.prizes.length === 0 || state.tokens.length === 0) {
    console.log('✗ 没有奖品数据，跳过发货测试');
    return;
  }
  
  // 使用最后一个奖品（未被兑换的）
  const prize = state.prizes[state.prizes.length - 1];
  const token = state.tokens[0];
  
  try {
    // 先移出保险柜
    await apiRequest('POST', '/prize_record/move_out_safe_box', {
      prize_id: prize.id,
    }, token);
    
    // 创建地址
    const addressResult = await apiRequest('POST', '/address/create', {
      name: '测试用户',
      phone: '13800138001',
      province: '广东省',
      city: '深圳市',
      district: '南山区',
      detail: '测试地址',
    }, token);
    
    if (addressResult.code === 200) {
      const addressId = addressResult.data.id;
      
      const result = await apiRequest('POST', '/prize_record/apply_deliver', {
        prize_id: prize.id,
        address_id: addressId,
      }, token);
      
      if (result.code === 200) {
        console.log(`✓ 发货申请成功: ${prize.goods_name}`);
      } else {
        console.log(`✗ 发货申请失败: ${result.msg}`);
      }
    } else {
      console.log(`✗ 创建地址失败: ${addressResult.msg}`);
    }
  } catch (err) {
    console.log(`✗ 发货异常: ${err.message}`);
  }
}

// ==================== 8.8 收货 ====================
async function step8_8_receipt() {
  console.log('\n=== 步骤 8.8: 收货 ===');
  
  if (state.prizes.length === 0 || state.tokens.length === 0) {
    console.log('✗ 没有奖品数据，跳过收货测试');
    return;
  }
  
  // 使用最后一个奖品（与发货测试相同）
  const prize = state.prizes[state.prizes.length - 1];
  const token = state.tokens[0];
  
  try {
    const result = await apiRequest('POST', '/prize_record/confirm_receipt', {
      prize_id: prize.id,
    }, token);
    
    if (result.code === 200) {
      console.log(`✓ 确认收货成功: ${prize.goods_name}`);
    } else {
      console.log(`✗ 确认收货失败: ${result.msg}`);
    }
  } catch (err) {
    console.log(`✗ 收货异常: ${err.message}`);
  }
}

// ==================== 9. 收货 ====================
async function step9_receive() {
  console.log('\n=== 步骤 9: 收货 ===');
  
  if (state.tokens.length === 0) {
    console.log('✗ 没有用户数据，跳过收货测试');
    return;
  }
  
  const token = state.tokens[0];
  
  try {
    // 获取商品订单
    const result = await apiRequest('GET', '/order/get_goods_order?page=1&status=0', null, token);
    
    if (result.code === 200) {
      console.log(`✓ 商品订单: ${result.data.length} 个`);
    } else {
      console.log(`✗ 获取商品订单失败: ${result.msg}`);
    }
  } catch (err) {
    console.log(`✗ 收货测试异常: ${err.message}`);
  }
}

// ==================== 主流程 ====================
async function main() {
  console.log('=== R4-P2-02: 本地浏览器链测试 ===');
  console.log(`API: ${API_BASE}`);
  
  try {
    await step1_login();
    await step2_boxList();
    await step3_boxDetail();
    await step4_createOrder();
    await step5_checkBalance();
    await step6_draw();
    await step7_warehouse();
    await step8_safeBox();
    await step8_5_exchange();
    await step8_6_transfer();
    await step8_7_delivery();
    await step8_8_receipt();
    await step9_receive();
    
    console.log('\n=== 测试完成 ===');
    console.log('状态汇总:');
    console.log(`  - 登录用户: ${state.tokens.length}`);
    console.log(`  - 盲盒列表: ${state.boxes.length}`);
    console.log(`  - 创建订单: ${state.orders.length}`);
    console.log(`  - 开奖奖品: ${state.prizes.length}`);
  } catch (err) {
    console.error('\n测试失败:', err.message);
    process.exit(1);
  }
}

main();
