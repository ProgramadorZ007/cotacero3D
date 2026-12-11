import { createSimulatedDataSource } from "./data/simulated/simulatedDataSource";
import { PanelErrorBoundary } from "./ui/hud/PanelErrorBoundary";
import { RightPanel } from "./ui/hud/RightPanel";
import { SimulationPanel } from "./ui/hud/SimulationPanel";
import { TopBar } from "./ui/hud/TopBar";
import { MapCanvas } from "./ui/map/MapCanvas";
import { ViewerProvider, useViewer } from "./ui/state/ViewerProvider";

const dataSource = createSimulatedDataSource();

function Hud() {
  const { state } = useViewer();

  return (
    <>
      <div className="pointer-events-none fixed inset-x-4 top-4 z-10">
        <div className="pointer-events-auto">
          <PanelErrorBoundary name="Barra superior">
            <TopBar />
          </PanelErrorBoundary>
        </div>
      </div>

      {state.view === "operador" && (
        <div className="pointer-events-auto fixed bottom-4 left-4 top-24 z-10 overflow-y-auto overscroll-contain">
          <PanelErrorBoundary name="Simulación" className="w-72">
            <SimulationPanel />
          </PanelErrorBoundary>
        </div>
      )}

      <div className="pointer-events-auto fixed bottom-4 right-4 top-24 z-10 flex flex-col overflow-hidden">
        <PanelErrorBoundary name="Operaciones" className="w-96">
          <RightPanel />
        </PanelErrorBoundary>
      </div>
    </>
  );
}

function App() {
  return (
    <ViewerProvider dataSource={dataSource}>
      <MapCanvas />
      <Hud />
    </ViewerProvider>
  );
}

export default App;
