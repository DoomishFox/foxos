
import { StructuredCloneable, Descriptor, ResourceDescriptor, AsyncEventTarget, AsyncSemaphore, Path, SyscallResultFrom } from './foxos.js'
/** @import { OsInterface, OSProcIPCSignal, OSProcResultSignal, OSProcSignal, OSProcSignalEvent, OSProcSyscallSignal, OSProcSysoutSignal, OSProcUiTaskSignal, OSProcUpdateSignal, ProcInfo } from 'foxos/types/process.js' */
/** @import { FoxUI } from 'foxdesktop/foxui.js' */
/** @import { AsyncSyscallResult, SyscallResult } from 'foxos/types/syscall.js'*/

/**
 * @typedef {'stopped'|'running'|'failed'} OSProcState
 */

export const os_proc_state = Object.freeze({
   /** @type {OSProcState} */
   STOPPED: 'stopped',
   /** @type {OSProcState} */
   RUNNING: 'running',
   /** @type {OSProcState} */
   FAILED: 'failed'
})

export const process_result = Object.freeze({
   PANIC: 0,
   STOP: 1,
   OK: 2
})

export const process_msg = Object.freeze({
   ERR: 0,
   STD: 1,
   PROMT: 2,
})

export const syscall_converters = {
   /**
    * @param {string} call
    * @param {any} args
    */
   args: (call, args) => syscall_converters.convert('args', call, args),
   /**
    * @template T
    * @param {string} call
    * @param {any} result
    * @param {number} [proc_id]
    * @returns {SyscallResult<T>}
    */
   result: (call, result, proc_id = undefined) => SyscallResultFrom(result.ok ?
      { ok: true, value: syscall_converters.convert('result', call, result.value) } :
      result,
      {
         proc_id: proc_id,
         during: 'syscall:result',
         msg: call,
      }
   ),
   convert: (/** @type {'args'|'result'} */ selector, /** @type {string} */ call, /** @type {any} */ data) => {
      const [c1, c2] = call.split('.')
      let tfunc = syscall_converters.result_converters[c1]
      if (c2) tfunc = tfunc[c2]
      if (tfunc)
         return tfunc[selector](data)
      return data
   },
   result_converters: {
      load: {
         args: ({ path }) => { return { path: Path.from(path) } },
         result: (obj) => ResourceDescriptor.from(obj)
      },
      proc: {
         info: {
            result: (obj) => ProcessDescriptor.from(obj.value)
         },
         list: {
            result: (obj) => obj.map(pd => ProcessDescriptor.from(pd))
         },
      },
      virt: {
         load: {
            result: (obj) => {
               return ResourceDescriptor.from(obj)
            }
         }
      }
   }
}

/**
 * ProcessDescriptors are small, lightweight objects that describe a Process. ProcessDescriptors must remain 
 * lightweight and structured-clone-able (implementing the StructuredClone interface) because they get created 
 * on the fly. Should a process ask for information about another process they will receive a 
 * ProcessDescriptor.
 * 
 * Contains getters for process state and result. These are *snapshots* of the state and result and are not 
 * awaitable (like the state and result in OSProcess objects). A user Process awaiting the completion of
 * another process is considered an antipattern. The state and result values do, however, update when the
 * OSProcess object updates (using a SharedArrayBuffer under the hood).
 * @todo **share state and result properly, does not work right now.**
 * @implements {StructuredCloneable}
 */
export class ProcessDescriptor extends Descriptor {
   /**
    * @template {StructuredCloneable} T
    * @param {object} obj
    * @returns {T}
    */
   static from(obj) {
      const out = { ...Object.create(ProcessDescriptor), ...obj }
      out.resource = ResourceDescriptor.from(out.resource)
      return out
   }

   /** @type {number} */
   parent_id
   /** @type {ResourceDescriptor} */
   resource

   /** @param {{id: number, parent_id: number, name: string, resource: ResourceDescriptor}} args */
   constructor({ id, parent_id, name, resource }) {
      super('process', id, name)
      this.parent_id = parent_id
      this.resource = resource
   }

   /** @type {SharedArrayBuffer} */
   _data_buffer

   get state() {
      const data_view = new Uint8Array(this._data_buffer)
      return data_view[0]
      //TODO atomics
   }

   get result() {
      const data_view = new Uint8Array(this._data_buffer)
      return data_view[1]
      //TODO atomics
   }
}


/**
 * {@link OSProcess} is the fundamental building block of user processes. They exist in the main thread and act as a
 * translation layer between process threads and the core system.
 * @template {Process} T User code class for the process that will be run on the thread.
 * @template {FoxUI} U
 */
export class OSProcess extends AsyncEventTarget {
   /** @type {number} */
   #id
   get id() {
      return this.#id
   }

   /** @type {number} */
   #owning_id

   /** @type {string} */
   #name
   get name() { return this.#name }

   /** @type {ResourceDescriptor} */
   #resource

   /** @type {Worker} */
   #worker

   /** @type {(call: string, args: object) => AsyncSyscallResult<any>} */
   #syscall
   get syscall() { return this.#syscall }

   /** @type {AsyncSemaphore<OSProcState>} */
   #state
   get state() { return this.#state }

   /** @type {Promise<number>} */
   get result() {
      return this.promise_for('result')
   }

   /** @type {(buffer: string) => void} */
   sysin = (buffer) => this.#worker.postMessage({
      type: 'sysin',
      from: 'foxos.core',
      buffer
   })

   /** @param {(channel: number, msg: string) => void} value */
   set onsysout(value) {
      this.addEventListener('sysout', (/** @type {CustomEvent} */ event) => {
         value(event.detail.channel, event.detail.msg)
      })
   }

   /** @type {(id: number, data: object) => void} */
   ipcin = (source_id, data) => this.#worker.postMessage({
      type: 'ipcin',
      from: 'foxos.core',
      id: source_id,
      data
   }, {
      // transfer is a single array of transferable objects
      transfer: Object.values(data).map(prop => {
         if (typeof prop === 'object' && '_is_transferable' in prop) return prop.transferable()
         // this is messy but its not worth creating an extension of messageport
         if (prop instanceof MessagePort) return [prop]
         return []
      }).flat()
   })

   /** @param {(target_id: number, data: object) => void} value */
   set onipcout(value) {
      this.addEventListener('ipcout', (/** @type {CustomEvent} */ event) => {
         value(event.detail.id, event.detail.data)
      })
   }

   /**
    * Create an OSProcess based on a ResourceDescriptor. You must provide a name and process ID.
    * @param {object} args
    * @param {number} args.id ID to be used by the process. ID **WILL NOT** be automatically generated.
    * @param {number} args.owning_id ID of owning (parent) process.
    * @param {string} args.name Process name doesn't really matter much, but you must provide at least something.
    * @param {ResourceDescriptor} args.resource
    * @param {(call: string, args: object) => AsyncSyscallResult<any>} args.onsyscall_callback Callback async function providing the name and args of the called syscall.
   */
   constructor({ id, owning_id, name, resource, onsyscall_callback }, threaded = true) {
      super()

      this.#id = id
      this.#owning_id = owning_id
      this.#name = name
      this.#resource = resource
      this.#syscall = onsyscall_callback

      this.#state = new AsyncSemaphore(os_proc_state.STOPPED)
      if (threaded) {
         this.#worker = new Worker('./osproc_worker.js', { type: 'module', name: `foxosproc:${this.#name}` })
         this.#worker.onerror = (err) => { console.error(err) }
         this.#worker.onmessageerror = (err) => { console.error(err) }
         this.#worker.onmessage = this.onmessage
      }
   }

   create_descriptor() {
      const descriptor = new ProcessDescriptor({
         id: this.#id,
         parent_id: this.#owning_id,
         name: this.#name,
         resource: this.#resource
      })
      //TODO: set up shared array buffer stuff for sharing state and results
      return descriptor
   }

   /**
    * @param {string} argstr  String that will be passed to user code on process start.
    * @returns {Promise<number>}
    */
   async start(argstr = '') {
      // check for and start UI
      const proc_module = await import(this.#resource.src)
      const manifest = proc_module.default.manifest
      //@ts-ignore
      this.onsignal.sysout({ channel: process_msg.STD, msg: `manifest: ${JSON.stringify(manifest)}` }) // DEBUG
      if ('ui_export' in manifest) {
         // now we know we have a UI, lets init it. we want to do this before
         // worker start because ui initialization can block? idk might change
         // later

         //this.#ui_resource = await this.syscall.load(new Path('/system32/bin/helloworld.js'))
         //this.#ui = new proc_module[manifest.ui_export](os_interface)
      }
      this.#worker.postMessage({
         type: 'start',
         from: 'foxos.core',
         proc_info: {
            id: this.#id,
            name: this.#name,
            resource: this.#resource
         },
         argstr: argstr
      })

      return this.result
   }

   /**
    * @param {OSProcSignalEvent} event 
    */
   onmessage = (event) => {
      /** @type {OSProcSignal} */
      const signal = event.data
      if (signal.from == `foxos.osproc.${this.#id}`)
         this.onsignal[signal.type](signal)
   }

   onsignal = {
      /** @param {OSProcUpdateSignal} signal */
      update: (signal) => {
         this.#state.value = signal.state
      },

      /** @param {OSProcSyscallSignal} signal */
      syscall: async (signal) => {
         // TODO: objects ig get serialized and deserialized somewhere in the message chain
         // so i have to make sure anything that relies on methods (like Paths) get fixed
         const syscall_result = await this.#syscall(signal.call, syscall_converters.args(signal.call, signal.args))
         this.#worker.postMessage({
            type: 'syscall',
            from: 'foxos.core',
            call: signal.call,
            result: syscall_result
         }, {
            // transfer is a single array of transferable objects
            transfer: Object.values(syscall_result).map(props => {
               if (typeof props === 'object' && '_is_transferable' in props) return props.transferable()
               return []
            }).flat()
         })
      },

      /** @param {OSProcSysoutSignal} signal */
      sysout: (signal) => {
         this.dispatch('sysout', {
            channel: signal.channel,
            msg: signal.msg
         })
      },

      /** @param {OSProcIPCSignal} signal */
      ipcout: (signal) => {
         this.dispatch('ipcout', {
            id: signal.id,
            data: signal.data
         })
      },

      /** @param {OSProcUiTaskSignal} signal */
      uitask: (signal) => {
         //if (this.#ui)
         //   this.#ui[signal.task](signal.data)
      },

      /** @param {OSProcResultSignal} signal */
      result: (signal) => {
         this.#state.value = signal.state
         this.dispatch('result', signal.result)
      }
   }
}

/**
 * @typedef {object} ProcessManifest
 * @property {string} [ui_export]
 */

/**
 * @typedef {object} ProcessArgs
 * @property {string} name
 * @property {OsInterface} os
 */

export class Process {
   static get result() { return process_result }
   static get msg() { return process_msg }

   /** @type {ProcessManifest} */
   static manifest = {}

   /** @type {number} */
   #id
   get id() {
      return this.#id
   }

   /** @type {string} */
   _name
   get name() {
      return this._name
   }
   set name(value) {
      this._name = value
   }

   /** @type {ResourceDescriptor} */
   #resource
   get resource() {
      return this.#resource
   }

   /** @type {OsInterface} */
   #os_interface
   get os() {
      return this.#os_interface
   }

   /**
    * @param {ProcInfo} proc_info
    */
   constructor(proc_info) {
      this.#id = proc_info.id
      this._name = proc_info.name
      this.#resource = proc_info.resource
   }

   /**
    * @param {number} id 
    * @returns {Process}
    */
   set_id(id) {
      if (!this.#id)
         this.#id = id
      return this
   }

   /**
    * @param {OsInterface} os_interface 
    * @returns {Process}
    */
   set_os_interface(os_interface) {
      this.#os_interface = os_interface
      //this.#os_interface.proc.onuievent = (event, data) => this.onuievent(event)
      return this
   }

   onuievent = (event) => { }

   /** @param {string} msg */
   write(msg) {
      if (this.os.sysio.sysout)
         this.os.sysio.sysout(Process.msg.STD, msg)
   }

   /** @param {string} msg */
   write_err(msg) {
      if (this.os.sysio.sysout)
         this.os.sysio.sysout(Process.msg.ERR, msg)
   }

   /** @returns {Promise<string>} */
   async input() {
      const sysin_result = await this.os.sysio.sysin.next()
      return sysin_result.value
   }

   /**
    * @param {string} [msg]
    * @returns {0}
    */
   panic(msg = undefined) {
      if (msg)
         this.write_err(msg)
      this.os.proc.result(Process.result.PANIC)
      return Process.result.PANIC
   }

   /**
    * @param {string} [msg]
    * @returns {1}
    */
   stop(msg = undefined) {
      if (msg)
         this.write(msg)
      this.os.proc.result(Process.result.STOP)
      return Process.result.STOP
   }

   /**
    * @param {string} [msg]
    * @returns {2}
    */
   ok(msg = undefined) {
      if (msg)
         this.write(msg)
      this.os.proc.result(Process.result.OK)
      return Process.result.OK
   }

   /**
    * @param {number} code
    * @param {string} [msg]
    * @returns {number}
    */
   err(code, msg = undefined) {
      if (msg)
         this.write_err(msg)
      this.os.proc.result(code)
      return code
   }

   /**
    * @param {string} [argstr]
    * @param {object} [options]
    * @returns {Promise<number>}
    */
   async main(argstr = '', options = {}) {
      return this.ok()
   }
}
