<template>
 <div class="welfare">
  <van-nav-bar :title="$t('Welfare.title')" />
  <div class="room-controls"><van-button plain block type="primary" @click="$router.push({name:'welfareCreateRoom'})">{{ $t('welfare.create_room') }}</van-button></div>
  <van-empty v-if="!loggedIn" :description="$t('common.login_to_view')">
    <template #image><van-icon name="gift-o" class="guest-symbol" aria-hidden="true" /></template>
    <van-button type="primary" round @click="$router.push('/login')">{{ $t('login.title') }}</van-button></van-empty>
  <van-loading v-else-if="loading" />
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
// 游客不发请求、不进错误态，只看登录引导
const loggedIn=ref(!!localStorage.getItem('token'))
const formatTime=value=>new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value))
async function load(reset=true){if(!loggedIn.value)return;if(loading.value)return;loading.value=true;error.value=false
 try{const current=reset?1:page.value;const res=await api.get('/welfare_room/list',{params:{page:current,limit:20}});if(res.code!==200 || !Array.isArray(res.data))throw Error('Invalid room response');rooms.value=reset?res.data:[...rooms.value,...res.data];page.value=current+1;more.value=res.data.length===20}catch{error.value=true}finally{loading.value=false}}
onMounted(()=>load(true))
</script>
<style scoped>
.welfare { min-height: 100vh; padding-bottom: calc(80px + env(safe-area-inset-bottom)); background: var(--bg-subtle); }
.room-controls { display: flex; gap: 12px; padding: 16px; }
.room-card { display: flex; flex-direction: column; gap: 8px; text-align: start; width: calc(100% - 32px); margin: 0 16px 12px; padding: 16px; border: 1px solid var(--border-color); border-radius: 12px; background: var(--bg-card-solid); color: var(--text-primary); font: inherit; cursor: pointer; }
.room-card:focus-visible { outline: 2px solid var(--focus-ring); }
</style>
