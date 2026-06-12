import { FoxosWindow } from "../../boot/foxinit";

export type UITaskEvent = { type: 'uitask', uitask: string }

export interface IFoxUI {
   window: FoxosWindow
   message_port: MessagePort

   uievent(type: string, data: object): void
   onuitask: <T extends UITaskEvent>(event: T) => void
}
