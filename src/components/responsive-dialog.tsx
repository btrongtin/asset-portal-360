import { createContext, type ReactElement, type ReactNode, useContext } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import { useMediaQuery } from '@/shared/hooks/use-media-query'

/** Tablets and up get a centred dialog; phones get a bottom drawer. */
const DESKTOP_QUERY = '(min-width: 768px)'

const IsDesktop = createContext(true)

interface ResponsiveDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  trigger: ReactElement
  title: string
  description: string
  children: ReactNode
}

/** A modal that is a Dialog on desktop and a Drawer on phones, with the same content. */
export function ResponsiveDialog({ open, onOpenChange, trigger, title, description, children }: ResponsiveDialogProps) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY)

  if (isDesktop) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)] sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <IsDesktop.Provider value>{children}</IsDesktop.Provider>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerTrigger asChild>{trigger}</DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle>{title}</DrawerTitle>
          <DrawerDescription>{description}</DrawerDescription>
        </DrawerHeader>
        <IsDesktop.Provider value={false}>{children}</IsDesktop.Provider>
      </DrawerContent>
    </Drawer>
  )
}

/** Scrollable middle of a ResponsiveDialog (the drawer can be shorter than its content). */
export function ResponsiveDialogBody({ children }: { children: ReactNode }) {
  const isDesktop = useContext(IsDesktop)
  return (
    // Scrolls when the screen is short (a phone on its side, a drawer); the edge room keeps focus outlines visible.
    <div
      className={
        isDesktop
          ? '-mx-1 flex min-h-0 flex-col gap-5 overflow-y-auto px-1 *:shrink-0'
          : 'flex min-h-0 flex-col gap-5 overflow-y-auto px-4 *:shrink-0'
      }
    >
      {children}
    </div>
  )
}

interface ResponsiveDialogFooterProps {
  /** Shown beside the actions, so it stays in view when the drawer body scrolls. */
  summary?: ReactNode
  /** Secondary action first, primary last. */
  children: ReactNode
}

/** Actions row: summary left and actions right on desktop; summary over stacked actions (primary on top) on phones. */
export function ResponsiveDialogFooter({ summary, children }: ResponsiveDialogFooterProps) {
  const isDesktop = useContext(IsDesktop)
  return isDesktop ? (
    <DialogFooter className="items-center">
      {summary && <div className="mr-auto min-w-0">{summary}</div>}
      {children}
    </DialogFooter>
  ) : (
    <DrawerFooter className="border-t">
      {summary}
      <div className="flex flex-col-reverse gap-2">{children}</div>
    </DrawerFooter>
  )
}
