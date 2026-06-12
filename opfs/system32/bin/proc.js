import {
   Process
} from 'http://localhost:8080/opfs/system32/foxos/process.js'

export default class Proc extends Process {
   /**
    * @param {string} [argstr]
    * @param {object} [options]
    * @returns {Promise<number>}
    */
   async main(argstr = '', options = {}) {
      const proc_descriptors = await this.os.syscall('proc.list', {})
      for (const descriptor of proc_descriptors.unwrap()) {
         let verbose = ''
         if (argstr.includes('-v')) {
            const path = descriptor.resource.name ? descriptor.resource.name : 'unknown'
            verbose = ` resource:<${path}>`
         }
         this.write(`${descriptor.id} :: [${descriptor.name}] <-(${descriptor.parent_id})${verbose}`)
      }
      return this.ok()
   }
}
