<template>
  <CrudList
    :title="config.title"
    :table="config.table"
    :search-fields="config.fields.slice(0, 3)"
    :form-fields="config.fields"
    :display-columns="config.fields"
    :field-labels="config.labels"
    :field-types="config.types"
    :field-options="config.options"
  />
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import CrudList from './components/CrudList.vue'
import { CRUD_PAGES } from './crud-config'

const route = useRoute()

const config = computed(() => {
  const path = route.path.replace(/^\//, '')
  return CRUD_PAGES.find(p => p.path === path) || {
    title: '未知页面',
    table: '',
    fields: [],
    labels: {},
    types: {},
  }
})
</script>
