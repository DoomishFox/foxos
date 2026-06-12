import { PathNotTraversableError } from "foxos/foxos.js"

/**
 * @template T
 * @template {Iterable<T>|AsyncIterable<T>} U
 * @function findInIterAsync
 * @param {U} items
 * @param {function(T): boolean} conditionFn
 * @returns {T|Promise<T>|undefined}
 */
export function iterUntilAsync(items, conditionFn) {
   // dedicated async check so we can ignore ts typechecking
   if (items[Symbol.asyncIterator] != null) {
      return (async () => {
         // @ts-ignore
         for await (const item of items) {
            if (conditionFn(item)) return item
         }
      })()
   } else {
      // @ts-ignore
      for (const item of items) {
         if (conditionFn(item)) return item
      }
   }
   return undefined
}

export function dataURItoBlob(dataurl) {
   let arr = dataurl.split(',')
   let mime = arr[0].match(/:(.*?);/)[1]
   let bstr = atob(arr[1])
   let n = bstr.length
   let u8arr = new Uint8Array(n)
   while (n--) {
      u8arr[n] = bstr.charCodeAt(n)
   }
   return new Blob([u8arr], { type: mime })
}

/**
 * @template T
 * @template U
 * @param {Array<U>} array 
 * @param {(acc: T, current: U) => T} callback 
 * @param {T} starting_value 
 */
export function reduceFor(array, callback, starting_value) {
   let accumulator = starting_value
   for (const item of array)
      callback(accumulator, item)
   return accumulator
}

/**
 * @template T
 * @template U
 * @param {Array<U>} array 
 * @param {(acc: T, item: U) => Promise<T>} callback 
 * @param {T} starting_value 
 */
export async function reduceForAsync(array, callback, starting_value) {
   let accumulator = starting_value
   for (const item of array)
      accumulator = await callback(accumulator, item)
   return accumulator
}

/**
 * @param {FileSystemDirectoryHandle} dir 
 * @param {Array<string>} subdirs 
 */
export function traverse_dir(dir, subdirs) {
   try {
      return reduceForAsync(subdirs,
         (acc, segment) => acc.getDirectoryHandle(segment),
         dir
      )
   } catch (e) {
      if (e instanceof DOMException && e.code === DOMException.NOT_FOUND_ERR)
         throw new PathNotTraversableError(`/${subdirs.join('/')}`)
      throw e
   }
}
