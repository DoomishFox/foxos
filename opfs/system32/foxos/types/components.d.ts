import { CustomElement } from "foxos/components.js"

export type AttributeBehavior = {
   target: string
   setter: string
   converter?: (obj: any) => any
}

export type EventBehavior = {
   target: string
   event: string
   callback: (element: CustomElement, event: Event) => void
   registered?: Boolean
}

export type ComponentDefinition = {
   name: string
   html: string
   style?: string
   attributes?: Array<[string, AttributeBehavior]>
   events?: Array<EventBehavior>
   accessors?: Array<{ name: string, target: string }>
   on_connected?: (element: CustomElement) => void
}
