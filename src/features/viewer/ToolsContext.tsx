import { createContext, useContext, useEffect, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from 'react';
import { useSprite } from '../../agent/sprite';
import type { ActionTab } from './ActionsPanel';
import type { MaskHandle } from './MaskCanvas';

export interface ToolsState {
  /** selected tool; 'info' = no tool selected */
  tab: ActionTab;
  setTab: Dispatch<SetStateAction<ActionTab>>;
  brush: number;
  setBrush: Dispatch<SetStateAction<number>>;
  erase: boolean;
  setErase: Dispatch<SetStateAction<boolean>>;
  /** handle of the mask canvas drawn on the centre image (edit/inpaint tool) */
  mask: RefObject<MaskHandle>;
}

const ToolsContext = createContext<ToolsState | null>(null);

/**
 * Shared viewer/tool state for one project screen: the centre Viewer's overlays and the tool
 * panels (phone drawer, desktop inspector) read and write the same state, so e.g. selecting
 * Crop in the inspector draws the crop box on the centre image.
 * Wrap the whole project screen in this; `imageId` is the open image (undefined = gallery).
 * The selected tool, brush and erase mode persist across image changes (prev/next, opening
 * another image, closing the viewer); only the mask painting resets per image — the mask
 * canvas remounts via key={imageId} in the Viewer.
 */
export function ToolsProvider({ imageId, children }: { imageId: string | undefined; children: ReactNode }) {
  const [tab, setTab] = useState<ActionTab>('info');
  const [brush, setBrush] = useState(48);
  const [erase, setErase] = useState(false);
  const mask = useRef<MaskHandle>(null);
  const openFor = useSprite((s) => s.openFor);

  // sprite mode opens new images straight in the Remove background tab
  useEffect(() => {
    if (openFor && openFor === imageId) {
      setTab('cutout');
      useSprite.setState({ openFor: undefined });
    }
  }, [openFor, imageId]);

  return <ToolsContext.Provider value={{ tab, setTab, brush, setBrush, erase, setErase, mask }}>{children}</ToolsContext.Provider>;
}

export function useTools(): ToolsState {
  const ctx = useContext(ToolsContext);
  if (!ctx) throw new Error('useTools must be used within ToolsProvider');
  return ctx;
}
