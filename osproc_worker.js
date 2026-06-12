import { AsyncQueue, AsyncMapQueue, ResourceDescriptor } from "http://localhost:8080/opfs/system32/foxos/foxos.js"
import { os_proc_state, Process, syscall_converters } from "http://localhost:8080/opfs/system32/foxos/process.js"
/** @import { OSProcState } from 'foxos/process.js' */
/** @import { OsInterface, OSProcSignalEvent, OSProcSignal, OSProcStartSignal, OSProcUiEventSignal, OSProcUpdateSignal, OSProcSyscallSignal, OSProcSysinSignal, OSProcIPCSignal } from 'foxos/types/process.js' */
/** @import { SyscallResult } from 'foxos/types/syscall.js' */

/**
 * @param {string} type
 * @param {object} payload
 * @returns {OSProcSignal}
 */
function OSProcSignal(type, payload) {
   return Object.assign({
      type,
      from: `foxos.osproc.${handler.id}`
   }, payload)
}

/**
 * @template T
 * @param {T} value 
 * @returns {IteratorResult<T>}
 */
function IteratorResult(value) {
   return {
      value,
      done: false
   }
}

const thread = {
   /** @param {OSProcState} state  */
   update: (state) => {
      handler.state = state
      self.postMessage(OSProcSignal('update', {
         state: state
      }))
   },

   /**
    * @param {string} call
    * @param {Array} args
    */
   syscall: (call, args) => {
      self.postMessage(OSProcSignal('syscall', {
         call,
         args
      }), { transfer: args.map(arg => arg.transferable()).flat() })
   },

   /**
    * @template T
    * @param {string} call
    * @param {Array} args
    * @returns {Promise<T>}
    */
   syscall_result: (call, args) => {
      self.postMessage(OSProcSignal('syscall', {
         call,
         args
      }), { transfer: args.map(arg => arg.transferable()).flat() })
      return thread.syscall_result_queue.dequeue(call)
   },

   /** @type {AsyncMapQueue<SyscallResult<any>>} */
   syscall_result_queue: new AsyncMapQueue(),

   /** @type {OsInterface} */
   os_interface: {
      syscall: (call, args) => {
         const options = {
            // transfer is a single array of transferable objects
            transfer: Object.values(args).map(arg => {
               if (typeof arg === 'object' && '_is_transferable' in arg) return arg.transferable()
               return []
            }).flat()
         }
         self.postMessage(OSProcSignal('syscall', {
            call,
            args
         }), options)
         return thread.syscall_result_queue.dequeue(call)
      },

      sysio: {
         /**
          * @param {number} channel 
          * @param {string} msg 
          */
         sysout: (channel, msg) => self.postMessage(
            OSProcSignal('sysout', {
               channel,
               msg
            })),

         /** @type {AsyncQueue<string>} */
         sysin: new AsyncQueue(),

         /**
          * @param {number} target_id 
          * @param {object} data 
          */
         ipcout: (target_id, data) => self.postMessage(
            OSProcSignal('ipcout', {
               id: target_id,
               data
            }), {
            // transfer is a single array of transferable objects
            transfer: Object.values(data).map(prop => {
               if (typeof prop === 'object' && '_is_transferable' in prop) return prop.transferable()
               if (prop instanceof MessagePort) return [prop]
               return []
            }).flat()
         }),

         /** @type {AsyncQueue<{source_id: number, data: object}>} */
         ipcin: new AsyncQueue(),
      },

      proc: {
         result: (result) => {
            const result_state = result > Process.result.PANIC ? os_proc_state.STOPPED : os_proc_state.FAILED
            handler.state = result_state
            thread.update(handler.state)
            postMessage(OSProcSignal('result', {
               state: result_state,
               result
            }))
         }
      }
   },
}

/**
 * @param {OSProcSignalEvent} event
 * */
self.onmessage = (event) => {
   /** @type {OSProcSignal} */
   const signal = event.data
   //   if (event.ports.length > 0) {
   //      signal.data.port = event.ports[0]
   //   }
   if (signal.from == 'foxos.core' || signal.from == `foxos.osproc.${handler.id}.ui`)
      handler[signal.type](signal)
}

/** @template {Process} T */
const handler = {
   /** @type {number} */
   id: -1,

   /** @type {T|undefined} */
   proc: undefined,

   /** @type {OSProcState} */
   state: os_proc_state.STOPPED,

   /** @param {OSProcStartSignal} signal */
   start: async (signal) => {
      handler.id = signal.proc_info.id
      thread.update(os_proc_state.RUNNING)
      
      signal.proc_info.resource = ResourceDescriptor.from(signal.proc_info.resource)
      const proc_module = await import(signal.proc_info.resource.src)
      handler.proc = new proc_module.default(signal.proc_info)
         .set_os_interface(thread.os_interface)
         .main(signal.argstr)
   },

   /** @param {OSProcUpdateSignal} _signal */
   update: (_signal) => thread.update(handler.state),

   /** @param {OSProcSysinSignal} signal */
   sysin: (signal) => {
      thread.os_interface.sysio.sysin.enqueue(signal.buffer)
   },

   /** @param {OSProcIPCSignal} signal */
   ipcin: (signal) => {
      thread.os_interface.sysio.ipcin.enqueue({ source_id: signal.id, data: signal.data })
   },

   /** @param {OSProcUiEventSignal} signal */
   uievent: (signal) => {

   },

   /** @param {OSProcSyscallSignal} signal */
   syscall: (signal) => {
      thread.syscall_result_queue.enqueue(signal.call, syscall_converters.result(signal.call, signal.result, handler.id))
   }
}
