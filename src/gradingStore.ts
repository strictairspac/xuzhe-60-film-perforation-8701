import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { gradingWorkspace } from './core/gradingState'

export const useGrading = defineStore('grading', () => {
  const state = shallowRef(gradingWorkspace.state())
  gradingWorkspace.subscribe(() => {
    state.value = gradingWorkspace.state()
  })
  return { state }
})

export { gradingWorkspace }
