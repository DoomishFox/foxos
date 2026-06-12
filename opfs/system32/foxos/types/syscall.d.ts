import { ResourceDescriptor, FileDescriptor, Descriptor, FoxosError, Path, FoxosErrorDescriptor } from "foxos.js"
import { OSProcess, HookDescriptor, ProcessDescriptor } from "foxos/process.js"

export interface FileStat {
   name: string;
   type: FileType;
   pathstr: string;
   children: string[];
}

// used in Process (application side) to cleanly return errors to user code. core code handles
// syscall errors through normal promise exception mechanics.
export type AsyncSyscallResult<T> = Promise<SyscallResult<T>>
export type SyscallResult<T> = SyscallOkResult<T> | SyscallErrResult
export type SyscallOkResult<T> = {
   ok: boolean
   value: T
   unwrap?(): T
}
export type SyscallErrResult = {
   ok: boolean
   throws: FoxosErrorDescriptor
   unwrap?(msg?: string): never
}

export type System = {
   environment: HTMLElement
   console: SystemConsole
   fs_root: FileSystemDirectoryHandle
   resource_cache: Map<number, { descriptor: ResourceDescriptor; resource: Resource} >
   file_cache: Map<number, { descriptor: FileDescriptor; handle: FileSystemFileHandle} >
   process_cache: Map<number, OSProcess>

   executor: <T>(call: string, args: object) => AsyncSyscallResult<T>,

   init: (args: {resource: ResourceDescriptor}) => Promise<ProcessDescriptor>
   show: (args: {element: HTMLElement}) => Promise<void>
   
   load: (args: {path: Path}) => Promise<ResourceDescriptor>
   free: <T extends Descriptor>(args: {descriptor: T}) => Promise<void>
   file: {
      info: (args: {path: Path}) => Promise<FileStat>
      open: (args: {path: Path, options: any}) => Promise<FileDescriptor>
      kill: (args: {path: Path, options: any}) => Promise<void>
   }
   proc: {
      info: (args: {process_id: number,}) => Promise<ProcessDescriptor>
      open: (args: {parent_id: number, resource: ResourceDescriptor, options?: { name?: string, argstr?: string }}) => Promise<ProcessDescriptor>
      kill: (args: {process_id: number,}) => Promise<void>
      list: () => Promise<Array<ProcessDescriptor>>
   }
   virt: {
      load: (args: {name: string, url: string}) => Promise<ResourceDescriptor>
   }
}
