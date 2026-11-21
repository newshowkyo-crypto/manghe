from pathlib import Path
import shutil,json
r=Path(__file__).resolve().parents[1]
files={
'src/h5/src/views/Welfare.vue':'''<template>
 <div class="welfare">
  <van-nav-bar :title="$t('Welfare.title')" />
  <div class="room-controls"><van-button type="primary" @click="$router.push({name:'welfareCreateRoom'})">{{ $t('welfare.create_room') }}</van-button><van-button @click="load(true)">{{ $t('common.retry') }}</van-button></div>
  <van-loading v-if="loading" />
  <van-empty v-else-if="error" :description="$t('common.network_error')"><van-button @click="load(true)">{{ $t('common.retry') }}</van-button></van-empty>
  <van-empty v-else-if="!rooms.length" :description="$t('common.no_data')" />
  <button v-for="room in rooms" :key="room.id" class="room-card" @click="$router.push({name:'welfareDetails',params:{id:room.id}})">
   <strong>{{ room.name }}</strong><van-icon v-if="room.have_password" name="lock" />
   <span>{{ room.status===1?$t('welfare.waiting'):$t('welfare.ended') }}</span>
   <span>{{ $t('welfare.participants_count_template',{count:room.player_count}) }}</span>
   <span v-if="room.draw_at">{{ $t('welfare.lottery_time_template',{time:formatTime(room.draw_at)}) }}</span>
  </button>
  <van-button v-if="more && !loading" block @click="load(false)">{{ $t('common.load_more') }}</van-button>
 </div>
</template>
<script setup>
import {ref,onMounted} from 'vue'
import api from '../utils/api'
const rooms=ref([]),loading=ref(false),error=ref(false),page=ref(1),more=ref(false)
const formatTime=value=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value))
async function load(reset=true){if(loading.value)return;loading.value=true;error.value=false
 try{const current=reset?1:page.value;const res=await api.get('/welfare_room/list',{params:{page:current,limit:20}});if(res.code!==200 || !Array.isArray(res.data))throw Error('Invalid room response');rooms.value=reset?res.data:[...rooms.value,...res.data];page.value=current+1;more.value=res.data.length===20}catch{error.value=true}finally{loading.value=false}}
onMounted(()=>load(true))
</script>
<style scoped>
.welfare{min-height:100vh;padding-bottom:80px;background:var(--bg-page)}.room-controls{display:flex;gap:12px;padding:16px}.room-card{display:flex;flex-direction:column;gap:8px;text-align:start;width:calc(100% - 32px);margin:0 16px 12px;padding:16px;border:1px solid var(--border-color);border-radius:12px;background:var(--bg-card-solid);color:var(--text-primary);font:inherit}.room-card:focus-visible{outline:2px solid var(--brand-primary)}
</style>
''',
'src/h5/src/views/gameplay/WelfareCreateRoom.vue':'''<template>
 <div class="welfare-create">
  <van-nav-bar :title="$t('welfareCreateRoom.title')" left-arrow @click-left="$router.back()" />
  <van-form @submit="submit">
   <van-field v-model="form.room_name" :label="$t('welfare.room_name_label')" maxlength="100" :rules="[{required:true,message:$t('welfare.room_name_required')}]" :disabled="!!pending" />
   <van-field v-model="form.room_password" type="password" :label="$t('welfare.room_password_label')" maxlength="6" :placeholder="$t('welfare.room_password_create_placeholder')" :disabled="!!pending" />
   <van-field v-model="form.draw_at" type="datetime-local" :label="$t('welfare.lottery_time_label')" :rules="[{required:true,message:$t('welfare.lottery_time_required')}]" :disabled="!!pending" />
   <van-field v-model="form.activity_intro" type="textarea" :label="$t('welfare.activity_intro_label')" maxlength="1000" :disabled="!!pending" />
   <div class="gift-section"><h3>{{ $t('welfare.goods_label') }}</h3>
    <van-button native-type="button" :disabled="!!pending" @click="$router.push({name:'welfareChooseGift'})">{{ $t('welfare.click_to_add') }}</van-button>
    <div v-for="id in selected" :key="id" class="selected-gift">#{{ id }} <van-button size="small" native-type="button" :disabled="!!pending" @click="remove(id)">{{ $t('welfare.goods_remove_label') }}</van-button></div>
   </div>
   <div class="submit-bar"><van-button block round type="primary" native-type="submit" :disabled="!selected.length" :loading="submitting">{{ pending?$t('common.retry'):$t('welfare.confirm_create') }}</van-button></div>
  </van-form>
 </div>
</template>
<script setup>
import {ref,reactive,onMounted} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {showToast} from 'vant'
import api from '../../utils/api'
import {selectedPrizeIds,selectionKey} from '../../utils/welfareDraft'
const {t}=useI18n(),router=useRouter(),selected=ref(selectedPrizeIds()),submitting=ref(false),pending=ref(null)
const form=reactive({room_name:'',room_password:'',draw_at:'',activity_intro:''})
const intentKey='v6-welfare-create-intent'
onMounted(()=>{try{const stored=JSON.parse(sessionStorage.getItem(intentKey)||'null');if(stored?.request_id){pending.value=stored;Object.assign(form,stored);selected.value=stored.goods_list.map(g=>g.id)}}catch{sessionStorage.removeItem(intentKey)}})
function remove(id){selected.value=selected.value.filter(x=>x!==id);sessionStorage.setItem(selectionKey,JSON.stringify(selected.value))}
async function submit(){if(submitting.value)return;submitting.value=true
 try{if(!pending.value){const date=new Date(form.draw_at);if(!Number.isFinite(date.getTime()) || date.getTime()<=Date.now()){showToast(t('welfare.lottery_time_required'));return}
  pending.value={...form,draw_at:date.toISOString(),goods_list:selected.value.map(id=>({id})),request_id:crypto.randomUUID()};sessionStorage.setItem(intentKey,JSON.stringify(pending.value))}
  const result=await api.post('/welfare_room/create',pending.value)
  if(result.code!==200){if([400,404,409].includes(result.code)){pending.value=null;sessionStorage.removeItem(intentKey)}showToast(result.msg || t('common.operation_fail'));return}
  sessionStorage.removeItem(intentKey);sessionStorage.removeItem(selectionKey);showToast(t('welfare.create_success'));router.replace({name:'welfareDetails',params:{id:result.data.id}})
 }catch{showToast(t('common.network_error'))}finally{submitting.value=false}}
</script>
<style scoped>.welfare-create{min-height:100vh;background:var(--bg-page);padding-bottom:100px}.gift-section{padding:16px}.selected-gift{display:flex;gap:12px;align-items:center;margin:12px 0}.submit-bar{position:fixed;bottom:0;inset-inline:0;padding:16px;padding-bottom:calc(16px + env(safe-area-inset-bottom));background:var(--bg-card-solid)}</style>
''',
'src/h5/src/views/gameplay/WelfareDetails.vue':'''<template>
 <div class="welfare-detail">
  <van-nav-bar :title="$t('welfareDetails.title')" left-arrow @click-left="$router.back()" />
  <van-loading v-if="loading" />
  <van-empty v-else-if="error" :description="$t('common.network_error')"><van-button @click="load">{{ $t('common.retry') }}</van-button></van-empty>
  <template v-else-if="room">
   <section><h2>{{ room.name }}</h2><p>{{ room.status===1?$t('welfare.waiting'):$t('welfare.ended') }}</p><p>{{ room.description }}</p><p v-if="room.draw_at">{{ $t('welfare.lottery_time_template',{time:formatTime(room.draw_at)}) }}</p></section>
   <section><h3>{{ $t('welfare.participants_label') }}</h3><p v-for="player in room.players" :key="player.id">{{ player.nickname }} <small>{{ formatTime(player.joined_at) }}</small></p><van-empty v-if="!room.players.length" :description="$t('welfare.none_yet')" /></section>
   <section><h3>{{ $t('welfare.gift_list') }}</h3><div v-for="gift in room.prizes" :key="gift.id" class="room-gift"><img :src="gift.goods_image" :alt="gift.goods_name" /><span>{{ gift.goods_name }}</span><span v-if="gift.winner_id">{{ gift.winner_nickname }}</span></div></section>
   <section v-if="room.status===1 && !room.legacy_unverified">
    <van-field v-if="room.have_password" v-model="password" type="password" :label="$t('welfare.room_password_title')" autocomplete="off" />
    <van-button type="primary" block :loading="joining" @click="join">{{ $t('welfare.join_room_btn') }}</van-button>
   </section>
   <van-button block @click="load">{{ $t('common.retry') }}</van-button>
  </template>
 </div>
</template>
<script setup>
import {ref,onMounted,onUnmounted} from 'vue'
import {useRoute} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {showToast} from 'vant'
import api from '../../utils/api'
const {t}=useI18n(),route=useRoute(),room=ref(null),loading=ref(true),error=ref(false),password=ref(''),joining=ref(false)
let refresh
function formatTime(value){if(!value)return '';const date=new Date(/(Z|[+-]\\d{2}:\\d{2})$/.test(value)?value:value.replace(' ','T')+'Z');return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(date)}
async function load(){loading.value=true;error.value=false;clearTimeout(refresh)
 try{const response=await api.get('/welfare_room/detail',{params:{room_id:Number(route.params.id)}});if(response.code!==200)throw Error('Room failed');room.value=response.data
  if(room.value.status===1 && room.value.draw_at){const delay=Math.max(1000,Math.min(30000,new Date(room.value.draw_at).getTime()-Date.now()+100));refresh=setTimeout(load,delay)}
 }catch{error.value=true}finally{loading.value=false}}
async function join(){if(joining.value)return;joining.value=true
 try{const result=await api.post('/welfare_room/join',{room_id:Number(route.params.id),room_password:password.value});if(result.code!==200){showToast(result.msg || t('common.operation_fail'));return}password.value='';showToast(t('welfare.join_success'));await load()}catch{showToast(t('common.network_error'))}finally{joining.value=false}}
onMounted(load);onUnmounted(()=>clearTimeout(refresh))
</script>
<style scoped>.welfare-detail{min-height:100vh;padding-bottom:40px;background:var(--bg-page)}section{padding:16px;margin:12px;background:var(--bg-card-solid);border-radius:12px;overflow-wrap:anywhere}.room-gift{display:flex;gap:12px;align-items:center;margin:12px 0}.room-gift img{width:64px;height:64px;object-fit:cover}</style>
'''
}
for name,text in files.items():
 p=r/name;dest=r/'docs/evidence/r13-20261109-131855/source-before-welfare'/name;dest.parent.mkdir(parents=True,exist_ok=True)
 if not dest.exists():shutil.copy2(p,dest)
 p.write_text(text,encoding='utf8')
# Keep the existing 67-page gift picker; replace its false box/product source and empty confirm.
p=r/'src/h5/src/views/gameplay/WelfareChooseGift.vue';s=p.read_text('utf8')
dest=r/'docs/evidence/r13-20261109-131855/source-before-welfare'/p.relative_to(r);dest.parent.mkdir(parents=True,exist_ok=True)
if not dest.exists():shutil.copy2(p,dest)
s=s.replace("import api from '../../utils/api'","import api from '../../utils/api'\nimport {useI18n} from 'vue-i18n'\nimport {selectionKey,selectedPrizeIds} from '../../utils/welfareDraft'\nconst {t}=useI18n()")
s=s.replace("$t(","t(")
s=s.replace('(g.price ?? 0)','(g.prize_value / 100)').replace('g.price ?? 0','(g.prize_value / 100).toFixed(2)')
s=s.replace("selectedList.value.push(g)","if(selectedList.value.length>=10){showToast(t('welfare.max_gifts_limit'));return}\n    selectedList.value.push(g)")
s=s.replace("api.get('/box/list', { params: { keyword: keyword.value, limit: 50 } })","api.get('/welfare_room/eligible_gifts', { params: { keyword: keyword.value, limit: 100 } })")
s=s.replace("giftList.value = res.data?.list || res.data || []","if(res.code!==200)throw Error('Gift list failed')\n    giftList.value = res.data.list\n    selectedList.value=giftList.value.filter(g=>selectedPrizeIds().includes(g.id))")
s=s.replace("// 可以通过路由 query 或 store 传递选择结果，这里简单处理","sessionStorage.setItem(selectionKey,JSON.stringify(selectedList.value.map(g=>g.id)))")
s=s.replace("// 简单的前端过滤\n  if (!val) {\n    loadData()\n  }","loadData()")
p.write_text(s,encoding='utf8')
# Explicit reserved-state label for all active locales, not an untranslated English fallback.
labels={'zh-CN':'福利房待开奖','zh-TW':'福利房待開獎','en-US':'Reserved for welfare draw','es-419':'Reservado para el sorteo','es-ES':'Reservado para el sorteo','ja-JP':'福利ルーム抽選待ち','pt-BR':'Reservado para o sorteio','ko-KR':'나눔방 추첨 대기','ar-AE':'محجوز لسحب غرفة الهدايا'}
for locale,label in labels.items():
 p=r/f'src/h5/src/locales/{locale}.json';data=json.loads(p.read_text('utf8'));data['Warehouse']['status_welfare_reserved']=label;p.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
p=r/'src/h5/src/views/Warehouse.vue';s=p.read_text('utf8');s=s.replace("4: t('Warehouse.status_received')", "4: t('Warehouse.status_received'), 5: t('Warehouse.status_welfare_reserved')");p.write_text(s,encoding='utf8')
