import {
   fs_type,
   fs_mode,
   Path,
} from 'http://localhost:8080/headers/foxos.js'
import {
   Process
} from 'http://localhost:8080/headers/process.js'
import {
   FoxUI
} from 'http://localhost:8080/foxinit/ui.js'
/** @import {ProcInfo} from 'foxos/process.js' */

export class FoxShellUI extends FoxUI {

}

export default class FoxShell extends Process {
   static manifest = {
      ui_export: 'FoxShellUI'
   }

   /** @type {object} */
   environment = {}

   /** @type {Path} */
   cwd

   /** @param {ProcInfo} args */
   constructor(args) {
      super(args)
      this.user = 'fox'
   }

   get name() {
      if (this.cwd.is_root)
         return 'shell:/'
      return `shell:${this.cwd.target}`
   }

   get prompt() {
      return `${this.user}@${this.cwd.to_string()}#`
   }

   /**
    * @param {string} [argstr]
    * @returns {Promise<number>}
    */
   async main(argstr = '/') {
      this.write('hello world')
      return this.ok()
      const pathfile = await this.os.syscall.open(new Path('/boot/env/path.txt'), fs_mode.READ)
      //debugger
      const pathstr = await pathfile.text()
      this.environment.path = pathstr.split('\n').filter(Boolean).map(s => new Path(s))
      this.write(`[foxsh] found path: ${JSON.stringify(this.environment.path.map(p => p.to_string()))}`)
      this.cwd = new Path(argstr)

      this.os.sysio.sysout(Process.msg.PROMT, this.prompt)
      for await (const input of this.os.sysio.sysin) {
         this.write(`${this.prompt} ${input}`)

         //TODO: better input parsing
         const glyphs = input.split(' ').map(s => s.trim())
         const cmd = glyphs[0]

         switch (cmd) {
            case '': break
            case 'stop': {
               return this.stop()
            } break
            case 'echo': {
               if (glyphs.length > 1)
                  this.write(input.slice(input.indexOf(' ') + 1))
            } break
            case 'dir':
            case 'ls': {
               const path = this.cwd
               // TODO: add alternate path from arg
               const stat = await this.os.syscall.stat(path)
               if (stat.type == fs_type.DIR) {
                  const dir_list = ['..']
                  for (const child of stat.children)
                     dir_list.push(`\n${child}`)
                  this.write(dir_list.join(''))
               }
            } break
            case 'cd': {
               if (glyphs.length == 1) break
               // TODO: fix absolute pathing
               else if (glyphs[1].startsWith('/')) this.cwd = new Path('/')
               else if (glyphs[1] == '..') this.cwd.up()
               else {
                  const stat = await this.os.syscall.stat(this.cwd)
                  if (stat.children.some(c => c == glyphs[1]))
                     this.cwd.append(glyphs[1])
                  else
                     this.write_err(`${glyphs[1]} is not a directory`)
               }
            } break
            case 'exc':
            case 'run': {
               this.write_err('not implemented')
            } break
            default: {
               let result = -99
               const cmd_target = `${cmd}.js`
               const inner_args = input.slice(cmd.length + 1)
               for (const path_dir of this.environment.path) {
                  let stat
                  const exec_path = Path.join(path_dir, cmd_target)
                  try {
                     //this.write(`checking ${path_dir.to_string()}...`)
                     stat = await this.os.syscall.stat(exec_path)
                  } catch (e) {
                     if (e.name != 'FileNotFoundError')
                        this.write_err(`${e.name}::${e.message}`)
                  }
                  if (stat) {
                     this.write_err('not implemented yet!')
                     /*
                     const resource = await this.os.syscall.load(exec_path)
                     const proc = await this.os.syscall.proc(
                        cmd,
                        resource,
                        { sysoutCallback: (channel, msg) => this.os.sysio.sysout(channel, msg) }
                     )
                     const result = await this.os.syscall.exc(this.id, proc, inner_args)
                     if (result < Process.result.PANIC) {
                        this.write_err(`executable <${cmd}> exited with error code {${result}}`)
                     }
                     else if (result == Process.result.PANIC)
                        this.write_err(`executable <${cmd}> returned panic`)
   
                     await this.os.syscall.free(resource)
                     return this.ok()
                     */
                  }
               }
               this.write_err(`${cmd} not a recognized command or executable`)
            }
         }
         this.os.sysio.sysout(Process.msg.PROMT, this.prompt)
      }



      return this.ok()
   }
}