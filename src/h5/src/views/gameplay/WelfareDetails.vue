<template>
 <div class="welfare-detail">
  <van-nav-bar :title="$t('welfareDetails.title')" left-arrow @click-left="$router.back()" />
  <van-loading v-if="loading" />
  <van-empty v-else-if="error" :description="$t('common.network_error')"><van-button @click="load">{{ $t('common.retry') }}</van-button></van-empty>
  <template v-else-if="room">
   <p v-if="room.settlement_policy==='local_uniform_per_gift_v1'" class="policy-notice">{{ $t('welfare.local_policy_notice') }}</p>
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
import api, { userFacingMsg } from '../../utils/api'
const {t}=useI18n(),route=useRoute(),room=ref(null),loading=ref(true),error=ref(false),password=ref(''),joining=ref(false)
let refresh
function formatTime(value){if(!value)return '';const date=new Date(/(Z|[+-]\d{2}:\d{2})$/.test(value)?value:value.replace(' ','T')+'Z');return new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(date)}
async function load(){loading.value=true;error.value=false;clearTimeout(refresh)
 try{const response=await api.get('/welfare_room/detail',{params:{room_id:Number(route.params.id)}});if(response.code!==200)throw Error('Room failed');room.value=response.data
  if(room.value.status===1 && room.value.draw_at){const delay=Math.max(1000,Math.min(30000,new Date(room.value.draw_at).getTime()-Date.now()+100));refresh=setTimeout(load,delay)}
 }catch{error.value=true}finally{loading.value=false}}
async function join(){if(joining.value)return;joining.value=true
 try{const result=await api.post('/welfare_room/join',{room_id:Number(route.params.id),room_password:password.value});if(result.code!==200){showToast(userFacingMsg(result.msg, 'common.operation_fail'));return}password.value='';showToast(t('welfare.join_success'));await load()}catch{showToast(t('common.network_error'))}finally{joining.value=false}}
onMounted(load);onUnmounted(()=>clearTimeout(refresh))
</script>
<style scoped>.welfare-detail{min-height:100vh;padding-bottom:40px;background:var(--bg-page)}section{padding:16px;margin:12px;background:var(--bg-card-solid);border-radius:12px;overflow-wrap:anywhere}.room-gift{display:flex;gap:12px;align-items:center;margin:12px 0}.room-gift img{width:64px;height:64px;object-fit:cover}</style>
