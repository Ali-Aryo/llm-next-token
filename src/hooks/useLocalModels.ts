import { useEffect, useSyncExternalStore } from 'react'
import { getLocalModels, type LocalModelState } from '../model/localModels.ts'
import type { PredictOptions } from '../model/types.ts'

export interface LocalModelsApi {
  models: LocalModelState[]
  add(input: string): string | null
  remove(url: string): void
  connect(url: string): void
}

/** Live predictions from every connected llama-server for `text`. */
export function useLocalModels(text: string, opts: PredictOptions): LocalModelsApi {
  const store = getLocalModels()
  const models = useSyncExternalStore(store.subscribe, store.getSnapshot)

  useEffect(() => {
    void store.init()
  }, [store])

  const { temperature, topP, k } = opts
  useEffect(() => {
    store.request(text, { temperature, topP, k })
  }, [store, text, temperature, topP, k])

  return { models, add: store.add, remove: store.remove, connect: store.connect }
}
