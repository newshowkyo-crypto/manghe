<template>
  <div class="overseas-overview">
    <div class="page-header">
      <h2>Overseas Overview</h2>
      <p class="subtitle">MultiSite/MultiCurrency/MultiLanguageOperating Status Overview</p>
    </div>

    <!-- 站点卡片 -->
    <div class="site-grid">
      <div class="site-card" v-for="site in sites" :key="site.code">
        <div class="site-header">
          <span class="site-flag">{{ site.flag }}</span>
          <span class="site-name">{{ site.name }}</span>
          <el-tag :type="site.status === 1 ? 'success' : 'danger'" size="small">
            {{ site.status === 1 ? 'OperatingMedium' : 'Suspended' }}
          </el-tag>
        </div>
        <div class="site-stats">
          <div class="stat-item">
            <div class="stat-label">Currency</div>
            <div class="stat-value">{{ site.currency }}</div>
          </div>
          <div class="stat-item">
            <div class="stat-label">Language</div>
            <div class="stat-value">{{ site.language }}</div>
          </div>
          <div class="stat-item">
            <div class="stat-label">Order</div>
            <div class="stat-value">{{ site.orderCount }}</div>
          </div>
          <div class="stat-item">
            <div class="stat-label">GMV</div>
            <div class="stat-value">{{ site.gmv }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 改造进度 -->
    <div class="section">
      <h3>Progress</h3>
      <el-table :data="progressData" border>
        <el-table-column prop="module" label="Module" width="180" />
        <el-table-column prop="zhStatus" label="MediumSite" width="120">
          <template #default="{ row }">
            <el-tag :type="row.zhStatus === 'done' ? 'success' : 'info'" size="small">
              {{ row.zhStatus === 'done' ? 'Completed' : 'Not Started' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="enStatus" label="EnglishSite" width="120">
          <template #default="{ row }">
            <el-tag :type="row.enStatus === 'done' ? 'success' : 'info'" size="small">
              {{ row.enStatus === 'done' ? 'Completed' : 'Not Started' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="jaStatus" label="JapaneseSite" width="120">
          <template #default="{ row }">
            <el-tag :type="row.jaStatus === 'done' ? 'success' : 'info'" size="small">
              {{ row.jaStatus === 'done' ? 'Completed' : 'Not Started' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="esStatus" label="Spanish Site" width="120">
          <template #default="{ row }">
            <el-tag :type="row.esStatus === 'done' ? 'success' : 'info'" size="small">
              {{ row.esStatus === 'done' ? 'Completed' : 'Not Started' }}
            </el-tag>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 合规检查 -->
    <div class="section">
      <h3>RegionComplianceCheck</h3>
      <el-table :data="complianceData" border>
        <el-table-column prop="region" label="Region" width="120" />
        <el-table-column prop="policy" label="CompliancePolicy" />
        <el-table-column prop="status" label="Status" width="100">
          <template #default="{ row }">
            <el-tag :type="row.status === 1 ? 'success' : 'danger'" size="small">
              {{ row.status === 1 ? 'Compliance' : 'Pending Rectification' }}
            </el-tag>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import api from '../../utils/api'

const sites = ref([
  { code: 'zh-CN', name: 'MediumSite', flag: '🇨🇳', status: 1, currency: 'CNY', language: 'zh-CN', orderCount: 12580, gmv: '¥2,580,000' },
  { code: 'zh-TW', name: 'Traditional Site', flag: '🇹🇼', status: 1, currency: 'TWD', language: 'zh-TW', orderCount: 3200, gmv: 'NT$890,000' },
  { code: 'en-US', name: 'EnglishSite', flag: '🇺🇸', status: 1, currency: 'USD', language: 'en-US', orderCount: 8900, gmv: '$156,000' },
  { code: 'ja-JP', name: 'JapaneseSite', flag: '🇯🇵', status: 1, currency: 'JPY', language: 'ja-JP', orderCount: 4500, gmv: '¥12,800,000' },
  { code: 'es-419', name: 'Spanish Site', flag: '🇪🇸', status: 0, currency: 'EUR', language: 'es-419', orderCount: 0, gmv: '€0' },
])

const progressData = ref([
  { module: 'InterfaceMultiLanguage', zhStatus: 'done', enStatus: 'done', jaStatus: 'done', esStatus: 'pending' },
  { module: 'CurrencyandExchange Rate', zhStatus: 'done', enStatus: 'done', jaStatus: 'done', esStatus: 'pending' },
  { module: 'PaymentChannel', zhStatus: 'done', enStatus: 'done', jaStatus: 'done', esStatus: 'pending' },
  { module: 'CompliancePolicy', zhStatus: 'done', enStatus: 'done', jaStatus: 'done', esStatus: 'pending' },
  { module: 'Customer ServiceandAfter-sales', zhStatus: 'done', enStatus: 'done', jaStatus: 'done', esStatus: 'pending' },
])

const complianceData = ref([
  { region: 'China Mainland', policy: 'Real Name Authentication+Anti-addiction+ProbabilityDisclosure', status: 1 },
  { region: 'Taiwan China', policy: 'ProbabilityDisclosure+Consumer Protection', status: 1 },
  { region: 'United States', policy: 'State Compliance+Age Gate+Tax', status: 1 },
  { region: 'Japan', policy: 'Premiums and Representation Act+ProbabilityDisclosure', status: 1 },
  { region: 'Spain', policy: 'Juego Responsible+Age Verification', status: 0 },
])

const loadData = async () => {
  try {
    // 从 config_overseas 读取多站点Configuration
    const res = await api.get('/config/overseas')
    if (res.code === 200 && res.data) {
      // 根据Configuration生成站点列表
      const supportedLocales = (res.data.supported_locales || 'zh-CN,en-US,ja-JP,es-419').split(',')
      const localeMap = {
        'zh-CN': { name: 'MediumSite', flag: '🇨🇳', currency: 'CNY', language: 'zh-CN' },
        'zh-TW': { name: 'Traditional Site', flag: '🇹🇼', currency: 'TWD', language: 'zh-TW' },
        'en-US': { name: 'EnglishSite', flag: '🇺🇸', currency: 'USD', language: 'en-US' },
        'ja-JP': { name: 'JapaneseSite', flag: '🇯🇵', currency: 'JPY', language: 'ja-JP' },
        'es-419': { name: 'Spanish Site', flag: '🇪🇸', currency: 'EUR', language: 'es-419' },
      }
      sites.value = supportedLocales.map(code => ({
        code,
        ...(localeMap[code] || { name: code, flag: '🌐', currency: 'USD', language: code }),
        status: res.data.site_mode === 'multi' ? 1 : 0,
        orderCount: 0,
        gmv: '-',
      }))
    }
  } catch (e) {
    console.error('Loading Overseas Configuration Failed:', e)
  }
}

onMounted(loadData)
</script>

<style scoped>
.overseas-overview {
  padding: 20px;
}
.page-header {
  margin-bottom: 20px;
}
.page-header h2 {
  margin: 0 0 4px;
  font-size: 20px;
}
.subtitle {
  color: #909399;
  font-size: 14px;
  margin: 0;
}
.site-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}
.site-card {
  border: 1px solid #ebeef5;
  border-radius: 8px;
  padding: 16px;
  background: #fff;
}
.site-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.site-flag { font-size: 24px; }
.site-name { font-weight: 600; flex: 1; }
.site-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.stat-item {
  text-align: center;
  padding: 8px;
  background: #f5f7fa;
  border-radius: 6px;
}
.stat-label {
  font-size: 12px;
  color: #909399;
  margin-bottom: 4px;
}
.stat-value {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
}
.section {
  margin-top: 24px;
}
.section h3 {
  margin: 0 0 12px;
  font-size: 16px;
}
</style>
