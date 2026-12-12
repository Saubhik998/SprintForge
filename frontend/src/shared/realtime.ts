import { useEffect, useState } from 'react'
import type { HubConnection } from '@microsoft/signalr'
import { useQueryClient } from '@tanstack/react-query'
import type { Workspace } from './types'

export function useRealtime(workspaceId: string, enabled = true) {
  const client = useQueryClient()
  const [connection, setConnection] = useState('Connecting')
  useEffect(() => {
    if (!enabled) return
    let disposed = false
    let hub: HubConnection | undefined
    let debounce: ReturnType<typeof setTimeout> | undefined
    let retry: ReturnType<typeof setTimeout> | undefined
    const invalidate = () => {
      void client.invalidateQueries({ queryKey: ['workspace', workspaceId] })
      void client.invalidateQueries({ queryKey: ['workspaces'] })
    }
    const schedule = () => {
      clearTimeout(retry)
      if (!disposed) retry = setTimeout(() => void start(), 5000)
    }
    const join = async () => {
      await hub!.invoke('JoinWorkspace', workspaceId)
      if (!disposed) {
        setConnection('Live')
        invalidate()
      }
    }
    const start = async () => {
      try {
        if (!hub) {
          // Load the transport only for authenticated workspace routes.
          const { HubConnectionBuilder, LogLevel } =
            await import('@microsoft/signalr')
          if (disposed) return
          hub = new HubConnectionBuilder()
            .withUrl('/hubs/workspaces')
            .withAutomaticReconnect([0, 2000, 5000, 10000])
            .configureLogging(LogLevel.Error)
            .build()
          hub.on(
            'WorkspaceChanged',
            (event: { workspaceId: string; version: number }) => {
              const current = client.getQueryData<Workspace>([
                'workspace',
                workspaceId,
              ])
              if (
                event.workspaceId === workspaceId &&
                (!current || event.version > current.version)
              ) {
                clearTimeout(debounce)
                debounce = setTimeout(invalidate, 80)
              }
            },
          )
          hub.onreconnecting(() => {
            if (!disposed) setConnection('Reconnecting')
          })
          hub.onreconnected(() => {
            void join().catch(() => {
              if (!disposed) {
                setConnection('Offline')
                invalidate()
                void hub?.stop()
              }
            })
          })
          hub.onclose(() => {
            if (!disposed) {
              setConnection('Offline')
              invalidate()
              schedule()
            }
          })
        }
        if (disposed) return
        setConnection('Connecting')
        await hub.start()
        if (disposed) await hub.stop()
        else await join()
      } catch {
        if (!disposed) {
          setConnection('Offline')
          invalidate()
          await hub?.stop()
          schedule()
        }
      }
    }
    // Deferring start avoids negotiating a connection in React's discarded development effect.
    retry = setTimeout(() => void start(), 0)
    const focus = () => {
      if (!disposed) invalidate()
    }
    window.addEventListener('focus', focus)
    return () => {
      disposed = true
      clearTimeout(retry)
      clearTimeout(debounce)
      window.removeEventListener('focus', focus)
      hub?.off('WorkspaceChanged')
      void hub?.stop()
    }
  }, [workspaceId, client, enabled])
  return connection
}
