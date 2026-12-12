<template>
 <div class="welfare-create">
  <van-nav-bar :title="$t('welfareCreateRoom.title')" left-arrow @click-left="$router.back()" />
  <p class="policy-notice">{{ $t('welfare.local_policy_notice') }}</p>
  <van-form @submit="submit">
   <van-field v-model="form.room_name" :label="$t('welfare.room_name_label')" maxlength="100" :rules="[{required:true,message:$t('welfare.room_name_required')}]" :disabled="!!pending" />
   <van-field v-model="form.room_password" type="password" :label="$t('welfare.room_password_label')" maxlength="6" :placeholder="$t('welfare.room_password_create_placeholder')" />
   <van-field v-model="form.draw_at" type="datetime-local" :label="$t('welfare.lottery_time_label')" :rules="[{required:true,message:$t('welfare.lottery_time_required')}]" :disabled="!!pending" />
   <van-field v-model="form.activity_intro" type="textarea" :label="$t('welfare.activity_intro_label')" maxlength="1000" :disabled="!!pending" />
   <div class="gift-section"><h3>{{ $t('welfare.goods_label') }}</h3>
    <van-button native-type="button" :disabled="!!pending" @click="$router.push({name:'welfareChooseGift'})">{{ $t('welfare.click_to_add') }}</van-button>
    <div v-for="id in selected" :key="id" class="selected-gift">#{{ id }} <van-button size="small" native-type="button" :disabled="!!pending" @click="remove(id)">{{ $t('welfare.goods_remove_label') }}</van-button></div>
   </div>
   <div class="submit-bar"><van-button block round type="primary" native-type="submit" :disabled="!selected.length || !enabled" :loading="submitting">{{ enabled?(pending?$t('common.retry'):$t('welfare.confirm_create')):$t('common.feature_unavailable') }}</van-button></div>
  </van-form>
 </div>
</template>
<script setup>
import {ref,reactive,onMounted} from 'vue'
import {useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {showToast} from 'vant'
import api, { userFacingMsg } from '../../utils/api'
import {selectedPrizeIds,selectionKey} from '../../utils/welfareDraft'
const {t}=useI18n(),router=useRouter(),selected=ref(selectedPrizeIds()),submitting=ref(false),pending=ref(null)
const enabled=ref(false)
const form=reactive({room_name:'',room_password:'',draw_at:'',activity_intro:''})
const intentKey='v6-welfare-create-intent'
onMounted(()=>{try{const stored=JSON.parse(sessionStorage.getItem(intentKey)||'null');if(stored?.request_id){pending.value=stored;Object.assign(form,stored);selected.value=stored.goods_list.map(g=>g.id)}}catch{sessionStorage.removeItem(intentKey)}})
onMounted(async()=>{try{const result=await api.get('/welfare_room/rules');enabled.value=result.code===200 && result.data.enabled}catch{showToast(t('common.network_error'))}})
function remove(id){selected.value=selected.value.filter(x=>x!==id);sessionStorage.setItem(selectionKey,JSON.stringify(selected.value))}
async function submit(){if(submitting.value)return;submitting.value=true
 try{if(pending.value?.requires_password && !form.room_password){showToast(t('welfare.room_password_required'));return}
  if(!pending.value){const date=new Date(form.draw_at);if(!Number.isFinite(date.getTime()) || date.getTime()<=Date.now()){showToast(t('welfare.lottery_time_required'));return}
  pending.value={...form,draw_at:date.toISOString(),goods_list:selected.value.map(id=>({id})),request_id:crypto.randomUUID(),requires_password:!!form.room_password};const {room_password,...stored}=pending.value;sessionStorage.setItem(intentKey,JSON.stringify(stored))}
  pending.value.room_password=form.room_password
  const result=await api.post('/welfare_room/create',pending.value)
  if(result.code!==200){if([400,404,409].includes(result.code)){pending.value=null;sessionStorage.removeItem(intentKey)}showToast(userFacingMsg(result.msg, 'common.operation_fail'));return}
  sessionStorage.removeItem(intentKey);sessionStorage.removeItem(selectionKey);showToast(t('welfare.create_success'));router.replace({name:'welfareDetails',params:{id:result.data.id}})
 }catch{showToast(t('common.network_error'))}finally{submitting.value=false}}
</script>
<style scoped>.welfare-create{min-height:100vh;background:var(--bg-page);padding-bottom:100px}.gift-section{padding:16px}.selected-gift{display:flex;gap:12px;align-items:center;margin:12px 0}.submit-bar{max-width:500px;margin:auto;position:fixed;bottom:0;inset-inline:0;padding:16px;padding-bottom:calc(16px + env(safe-area-inset-bottom));background:var(--bg-card-solid)}</style>
