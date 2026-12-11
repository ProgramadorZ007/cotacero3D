import { Component, type ErrorInfo, type ReactNode } from 'react'
import { FloatingPanel } from './FloatingPanel'

export interface PanelErrorBoundaryProps {
  children?: ReactNode
  /** Nombre del panel, usado en el mensaje de error. */
  name?: string
  className?: string
}

interface PanelErrorBoundaryState {
  hasError: boolean
}

export class PanelErrorBoundary extends Component<
  PanelErrorBoundaryProps,
  PanelErrorBoundaryState
> {
  state: PanelErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): PanelErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Error de renderizado en panel', error, info.componentStack)
  }

  render(): ReactNode {
    if (this.state.hasError) {
      const label = this.props.name ? `el panel «${this.props.name}»` : 'este panel'
      return (
        <FloatingPanel role="alert" className={`p-4 text-sm text-slate-200 ${this.props.className ?? ''}`}>
          Ocurrió un error al mostrar {label}. El resto de la aplicación sigue funcionando.
        </FloatingPanel>
      )
    }
    return this.props.children
  }
}
