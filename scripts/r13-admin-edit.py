from pathlib import Path
import shutil
root=Path(__file__).resolve().parents[1];out=root/'docs/evidence/r13-20261109-103231'
for n in ['src/api/routes/admin-crud.js','src/admin/src/components/CrudEngine.vue','src/admin/src/layouts/MainLayout.vue']:
 src=root/n;dest=out/'source-before'/n
 if not dest.exists():dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(src,dest)
n='src/api/routes/admin-crud.js';p=root/n;s=p.read_text(encoding='utf-8')
a=s.index('  /* Legacy implementation');b=s.index(' */',a)+3
s=s[:a]+s[b:];p.write_text(s,encoding='utf-8')
n='src/admin/src/components/CrudEngine.vue';p=root/n;s=p.read_text(encoding='utf-8')
s=s.replace('// 权限（默认全开，后续可接角色权限）\nconst canAdd = computed(() => true)\nconst canEdit = computed(() => true)\nconst canDelete = computed(() => true)', '''// UI uses current server capabilities; the API still enforces every action.
const operations = ref([]), loadError = ref(false), sort = ref({ order_by:'id', sort_order:'DESC' })
const canAdd = computed(() => operations.value.includes('create'))
const canEdit = computed(() => operations.value.includes('update'))
const canDelete = computed(() => operations.value.includes('delete'))
const canExport = computed(() => operations.value.includes('export'))''')
s=s.replace('<el-button @click="handleExport">','<el-button v-if="canExport" @click="handleExport">')
s=s.replace('      <!-- 表格 -->','      <el-alert v-if="loadError" title="加载失败，请检查权限或重试" type="error" :closable="false" />\n      <!-- 表格 -->')
s=s.replace('@selection-change="handleSelectionChange"','@selection-change="handleSelectionChange"\n        @sort-change="handleSort"')
s=s.replace(':prop="f.prop"',':prop="f.prop"\n          sortable="custom"',1)
s=s.replace('  loading.value = true\n  try {','  loading.value = true\n  loadError.value = false\n  try {',1)
s=s.replace('      ...filters.value\n    }','      ...filters.value,\n      ...sort.value\n    }',1)
s=s.replace("    const res = await api.get(apiPath('list'), { params })", "    const [capabilities, res] = await Promise.all([api.get(apiPath('capabilities')), api.get(apiPath('list'), { params })])\n    operations.value = capabilities.data?.operations || []",1)
s=s.replace('    // 接口不存在时显示空列表','    loadError.value = true\n    operations.value = []')
s=s.replace('const handleSearch = () => {', '''const handleSort = ({prop,order}) => {
  sort.value = { order_by:order?prop:'id', sort_order:order==='ascending'?'ASC':'DESC' }
  pageNum.value = 1
  loadList()
}
const handleSearch = () => {''',1)
a=s.index("    const params = { ...filters.value, limit: 1000 }");b=s.index('    if (!data.length)',a)
s=s[:a]+'''    const data = []
    let totalRows = Infinity, exportPage = 1
    while (data.length < totalRows) {
      const res = await api.get(apiPath('export'), { params:{...filters.value,...sort.value,page:exportPage,limit:100} })
      const chunk = res.data || []
      totalRows = res.count
      if (!Number.isSafeInteger(totalRows) || (!chunk.length && data.length < totalRows)) throw new Error('Incomplete export')
      data.push(...chunk)
      exportPage++
    }
'''+s[b:]
s=s.replace('r.map(c => `"${c}"`)', '''r.map(c => {
      let text = String(c ?? '')
      if (/^[=+\\-@\\t\\r]/.test(text)) text = "'" + text
      return '"' + text.replace(/"/g, '""') + '"'
    })''')
s=s.replace("    const formData = new FormData()\n    formData.append('file', file.raw)\n    const res = await api.post('/admin/upload/image', formData,", "    const uploadData = new FormData()\n    uploadData.append('file', file.raw)\n    const res = await api.post('/admin/upload/image', uploadData,")
p.write_text(s,encoding='utf-8')
n='src/admin/src/layouts/MainLayout.vue';p=root/n;s=p.read_text(encoding='utf-8');s=s.replace('<router-view', '<router-view :key="$route.path"',1);p.write_text(s,encoding='utf-8')
print('Admin capabilities, sorting, complete export, errors, route isolation, upload binding updated')
