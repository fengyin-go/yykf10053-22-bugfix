<template>
  <section class="page" data-module="dispatch">
    <header class="page-head">
      <div>
        <h2>出动核对台</h2>
        <p class="page-desc">
          跨任务登记与收队总结的出动身份核对：同编号重复提交去重、站点证据比对、收队定位收据认领、迟到值班簿核查与转站再核。
        </p>
      </div>
    </header>
    <DispatchDesk />
  </section>
</template>

<script setup lang="ts">
import DispatchDesk from '@/components/DispatchDesk.vue'
</script>
