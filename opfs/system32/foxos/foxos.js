/** @import { SyscallErrResult, SyscallOkResult, SyscallResult } from 'foxos/types/syscall.d.ts' */


/**
 * Indicates that this object is structuredClone-able. Only exists as a real class because JSDoc is a fuck.
 */
export class StructuredCloneable {
   /** @type {string} */
   _cloned_type_name

   /**
    * @template {StructuredCloneable} T
    * @param {T} obj
    * @returns {T}
    */
   // should be a shallow copy
   static from(obj) { return { ...Object.create(this), ...obj } }

   constructor() {
      this._cloned_type_name = this.constructor.name
   }

}
export class Transferable extends StructuredCloneable {
   _is_transferable = true

   /** @returns {Array<any>} */
   transferable() { return new Array() }
}

/** @typedef {'NotImplemented' | 'FileNotFound' | 'PathNotTraversable' | 'ResourceNotLoaded' | 'ProcessNotRunning'} FoxosErrorType */

export class FoxosErrorDescriptor extends StructuredCloneable {
   /**
    * @param {FoxosError} err
    */
   constructor(err) {
      super()
      this.type = err.name
      this.cause = {
         ...err.cause,
         stack: err.stack.toString()
      }
      this.message = err.message
   }
}

export class FoxosError extends Error {
   /**
    * @param {FoxosErrorType} type
    * @param {object} [cause] should be a defined type eventually
    */
   constructor(type, cause = undefined) {
      super('Internal foxos error!', cause)
      this.name = type
      this.cause = { cause: cause }
   }

   /**
    * 
    * @param {FoxosErrorDescriptor} err 
    */
   static from(err, cause = {}) {
      const fox_err = new FoxosError(err.type, err.cause)
      fox_err.cause = Object.assign(fox_err.cause, cause)
      fox_err.message = `[js_err] ${err.message} \n @ ${err.cause.stack}`
      return fox_err
   }
}

export class NotImplementedError extends FoxosError {
   constructor() { super('NotImplemented') }
}
export class FileNotFoundError extends FoxosError {
   constructor(cause) { super('FileNotFound', cause) }
}
export class PathNotTraversableError extends Error {
   constructor(...args) {
      super(...args)
      this.name = 'PathNotTraversableError'
   }
}
export class ResourceNotLoadedError extends Error {
   constructor(...args) {
      super(...args)
      this.name = 'ResourceNotLoadedError'
   }
}

export class ProcessNotRunningError extends Error {
   constructor(...args) {
      super(...args)
      this.name = 'ProcessNotRunningError'
   }
}


/**
 * @template T
 * @param {T} value 
 * @returns {SyscallOkResult<T>}
 */
export const SyscallResultOk = (value) => {
   return {
      ok: true,
      value: value,
   }
}
/**
 * @param {FoxosError} throws 
 * @returns {SyscallErrResult}
 */
export const SyscallResultErr = (throws) => {
   return {
      ok: false,
      throws: new FoxosErrorDescriptor(throws),
   }
}
/**
 * @template T
 * @param {object} result 
 * @param {object} cause
 * @returns {SyscallResult<T>}
 */
export const SyscallResultFrom = (result, cause = {}) => {
   if (result.ok) result.unwrap = function () { return this.value }
   // for SOME reason this unwrap function shows up as a string if you console.log the result object. i have NO idea why it does this.
   else result.unwrap = function (msg) {
      const err = FoxosError.from(result.throws, cause)
      console.error('FoxosError:', `@proc(${err.cause.proc_id})`, `[${err.cause.during}]::${err.cause.msg}\n>`, msg)
      throw err
      return undefined
   }
   return result
}


/**
 * @typedef {'read'|'write'|'append'} FileMode
 */

export const fs_mode = Object.freeze({
   /**
    * @type {FileMode}
    */
   READ: 'read',
   /**
    * @type {FileMode}
    */
   WRITE: 'write',
   /**
    * @type {FileMode}
    */
   APPEND: 'append'
})

/**
 * @typedef {'file'|'dir'} FileType
 */

export const fs_type = Object.freeze({
   /**
    * @type {FileType}
    */
   FILE: 'file',
   /**
    * @type {FileType}
    */
   DIR: 'dir'
})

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

export class AsyncEventTarget extends EventTarget {
   /** @type {Map<string, Promise>} */
   #promise = new Map()
   /**
    * @template T
    * @template {CustomEvent} U
    * @param {string} type 
    * @param {(event: U) => T} [callback] 
    * @returns {Promise<T>}
    */
   promise_for(type, callback = (event) => { return event.detail }) {
      if (!this.#promise.has(type))
         this.#promise.set(type, new Promise((resolve) => {
            const listener = (/** @type {U} */ event) => {
               this.removeEventListener(type, listener)
               resolve(callback(event))
            }
            this.addEventListener(type, listener)
         }))
      return this.#promise.get(type)
   }

   /**
    * @param {string} type 
    * @param {object} [payload]
    */
   dispatch(type, payload = undefined) {
      this.dispatchEvent(new CustomEvent(type, { detail: payload }))
   }
}

/** @template T */
export class AsyncSemaphore {
   /** @type {T} */
   #value
   /** @type {AsyncEventTarget} */
   #value_emitter

   /**
    * 
    * @param {T} initial 
    * @param {AsyncEventTarget} target 
    */
   constructor(initial = undefined, target = new AsyncEventTarget()) {
      this.#value = initial
      this.#value_emitter = target
   }

   /** @param {T} value */
   set value(value) {
      if (!this.#value == value) {
         this.#value = value
         this.#value_emitter.dispatch('itemchanged')
      }
   }

   get value() { return this.#value }

   /** @type {Promise<T>} */
   get next() {
      // always return a promise that resolves next time the semaphore's value changes
      return this.#value_emitter.promise_for('itemchanged', () => { return this.#value })
   }
}

/** @template T */
export class AsyncQueue extends AsyncEventTarget {
   /** @type {Array<T>} */
   #items = []

   get length() { return this.#items.length }

   /** @param {T} item */
   enqueue(item) {
      this.#items.push(item)
      this.dispatchEvent(new Event('itemadd'))
   }

   /** @param {(item: T) => void} value */
   set onenqueue(value) {
      for (let i = 0; i < this.#items.length; i++) {
         value(this.#items.shift())
      }
      this.addEventListener('itemadd', (_event) => {
         value(this.#items.shift())
      })
   }

   //dequeue() { return this.#items.shift() }
   /** @returns {Promise<T>} */
   dequeue() {
      if (this.length > 0)
         return Promise.resolve(this.#items.shift())
      //otherwise we need to return a promise that only resolves once a new item is enqueued
      return this.promise_for('itemadd', (_event) => { return this.#items.shift() })
   }

   /**
    * Async Iterator interface
    */
   [Symbol.asyncIterator]() {
      return this
   }
   /** @returns {Promise<IteratorResult<T>>} */
   async next() {
      return IteratorResult(await this.dequeue())
   }
   /** @returns {Promise<IteratorResult<T>>} */
   async return(_value) {
      return { value: undefined, done: true }
   }
   /** @returns {Promise<IteratorResult<T>>} */
   async throw(_exception) {
      return { value: undefined, done: true }
   }
}

/** @template T */
export class AsyncMapQueue {
   /** @type {Map<string, Array<T>>} */
   #items = new Map()
   /** @type {AsyncEventTarget} */
   #item_emitter = new AsyncEventTarget()

   /** @param {string} queue */
   length(queue) { return this.#items.get(queue).length }

   /**
    * @param {string} queue
    * @param {T} item
    */
   enqueue(queue, item) {
      if (this.#items.has(queue))
         this.#items.get(queue).push(item)
      else
         this.#items.set(queue, [item])
      this.#item_emitter.dispatchEvent(new Event(`on${queue}add`))
   }

   /**
    * @param {string} queue
    * @returns {Promise<T>}
    */
   dequeue(queue) {
      if (this.#items.has(queue)) {
         const item = this.#items.get(queue).shift()
         if (this.#items.get(queue).length == 0)
            this.#items.delete(queue)
         return Promise.resolve(item)
      }
      //otherwise we need to return a promise that only resolves once a new item is enqueued
      return this.#item_emitter.promise_for(`on${queue}add`, (_event) => {
         const item = this.#items.get(queue).shift()
         if (this.#items.get(queue).length == 0)
            this.#items.delete(queue)
         return item
      })
   }
}

export class Descriptor extends StructuredCloneable {
   /** @type {"resource"|"file"|"process"|"hook"} */
   type
   /** @type {number} */
   id
   /** @type {string} */
   name

   /**
    * @param {"resource"|"file"|"process"|"hook"} type
    * @param {number} id
    * @param {string} name
    */
   constructor(type, id, name) {
      super()
      this.type = type
      this.id = id
      this.name = name
   }

}

/**
 * Descriptor returned by system used to itentify a resource.
 */
export class ResourceDescriptor extends Descriptor {
   /** @type {string} */
   pathstr
   /** @type {string} */
   src

   /** @param {{id: number, name: string, pathstr: string, src: string}} args */
   constructor({ id, name, pathstr, src }) {
      super('resource', id, name)
      this.pathstr = pathstr
      this.src = src
   }
}

export class Resource {
   /**
    * @param {File} file
    */
   constructor(file) {
      /**
       * @type {Blob}
       */
      this.source = file
      /**
       * @type {string}
       */
      this._url = ''
   }

   get url() {
      if (!this._url) {
         this._url = URL.createObjectURL(this.source)
      }
      return this._url
   }

   /**
    * @param {string} name
    * @param {Path} path
    * @returns {ResourceDescriptor}
    */
   load_as(name, path) {
      return new ResourceDescriptor({
         id: 0,
         name: name,
         pathstr: path.to_string(),
         src: this.url
      })
   }

   close() {
      if (this._url) {
         URL.revokeObjectURL(this._url)
         this._url = ''
      }
   }
}

/**
 * @implements {Transferable}
 */
export class FileDescriptor extends Descriptor {
   _is_transferable = true
   transferable() {
      if (this.stream)
         return [this.stream]
      return []
   }

   /**
    * @param {any} obj 
    * @returns {boolean}
    */
   equals(obj) {
      if (typeof obj != 'object')
         return false
      if ('_is_transferable' in obj && obj instanceof FileDescriptor)
         return this.id == obj.id
      return this === obj
   }

   /** @type {string} */
   pathstr
   /** @type {FileMode} */
   mode

   /** @param {{id: number, name: string, pathstr: string, mode: FileMode}} args */
   constructor({ id, name, pathstr, mode }) {
      super('file', id, name)
      this.pathstr = pathstr
      this.mode = mode
   }

   /** @type {ReadableStream|WritableStream} */
   stream

   /** @param {ReadableStream} stream */
   reads(stream) {
      this.stream = stream
      return this
   }

   /** @param {FileSystemWritableFileStream} stream */
   writes(stream) {
      this.stream = stream
      return this
   }
}

export class Path extends StructuredCloneable {
   /**
    * @template {StructuredCloneable} T
    * @param {object} obj
    * @returns {T}
    */
   static from(obj) {
      return Object.setPrototypeOf(obj, new Path(''))
   }

   /** @type {Array<string>} */
   segments

   /**
    * @param {string} strpath
    */
   constructor(strpath) {
      super()
      this.segments = Path.str_split(strpath)
   }

   get length() {
      return this.segments.length
   }

   get is_root() {
      if (this.segments.length == 0)
         return true
      return false
   }

   /**
    * @returns {Array<string>}
    */
   get traversal() {
      if (this.segments.length == 0) throw new PathNotTraversableError(this.to_string())
      return this.segments.slice(0, -1)
   }

   /**
    * @returns {string}
    */
   get target() {
      if (this.segments.length == 0) throw new PathNotTraversableError(this.to_string())
      return this.segments.at(-1)
   }

   /**
    * @returns {{traversal: Array<string>, target: string}}
    */
   traverse() {
      if (this.segments.length == 0) throw new PathNotTraversableError(this.to_string())
      return {
         traversal: this.segments.slice(0, -1),
         target: this.segments.at(-1)
      }
   }

   up() {
      if (this.segments.length > 0)
         this.segments.pop()
   }

   /**
    * @param {string} strpath
    * @return {Path}
    */
   append(strpath) {
      this.segments.push(...Path.str_split(strpath))
      return this
   }

   to_string() {
      return `/${this.segments.join('/')}`
   }

   *[Symbol.iterator]() {
      for (let segment of this.segments) {
         yield segment
      }
   }

   /**
    * @param {string} seg1
    * @param {string} seg2
    * @returns {string}
    */
   static str_join(seg1, seg2) {
      return ((seg1.at(-1) == '/' ? seg1.slice(0, -1) : seg1)
         + '/'
         + (seg2.at(0) == '/' ? seg2.slice(1) : seg2))
   }

   /**
    * @param {string} path
    * @returns {Array<string>}
    */
   static str_split(path) {
      // make sure to trim leading root and trailing slash to avoid empty segments
      if (path === '/') { return [] }
      const path_ltrim = path.at(0) == '/' ? path.slice(1) : path
      const path_rtrim = path_ltrim.at(-1) == '/' ? path_ltrim.slice(0, -1) : path_ltrim
      return path_rtrim.split('/')
   }

   /**
    * @param {Path} path
    * @returns {Path}
    */
   static from_existing(path) {
      let new_path = Object.create(Path.prototype)
      new_path.segments = [...path.segments]
      return new_path
   }

   /**
    * @param {Path} path
    * @param {string} pathstr
    * @returns {Path}
    */
   static join(path, pathstr) {
      let new_path = Path.from_existing(path)
      new_path.append(pathstr)
      return new_path
   }
}
