import { AsyncQueue, ResourceDescriptor } from "../foxos.js";
import { AsyncSyscallResult } from "./syscall.js";

export interface OsInterface {
   syscall: (call: string, args: object) => AsyncSyscallResult<any>,

   sysio: {
      sysout: (channel: number, msg: string) => void
      sysin: AsyncQueue<string>
      ipcout: (target_id: number, data: object) => void
      ipcin: AsyncQueue<{source_id: number, data: object}>
   };
   proc: {
      result: (result: number) => void;
   };
}

export interface OSProcSignal {
   type: string
   from: string
}

export type OSProcUpdateSignal = OSProcSignal & { state: OSProcState} 

export type OSProcSyscallSignal = OSProcSignal & { call: string; args?: object; result?: object} 

export type OSProcSysoutSignal = OSProcSignal & { channel: number; msg: string} 

export type OSProcSysinSignal = OSProcSignal & { buffer: string} 

export type OSProcIPCSignal = OSProcSignal & { id: number; data: object} 

export type OSProcStartSignal = OSProcSignal & { proc_info: ProcInfo; argstr: string} 

export type OSProcUiTaskSignal = OSProcSignal & { task: string; data: object} 

export type OSProcUiEventSignal = OSProcSignal & { event: string; data: object} 

export type OSProcResultSignal = OSProcSignal & { state: OSProcState; result: number} 

export interface ProcInfo {
   id: number
   name: string
   resource: ResourceDescriptor
}

export interface OSProcSignalEvent extends MessageEvent {
   data: OSProcSignal
}

export type ProcessInterface = object

export interface Sysio {
   sysoutCallback: (channel: number, msg: string) => void
   sysin: (buffer: string) => void
}