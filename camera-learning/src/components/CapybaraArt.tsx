import { CapybaraVectorFallback } from './CapybaraVectorFallback';

/**
 * The hero is drawn as vector art so it stays crisp at any size and pixel
 * density. Outfit tokens (--buddy-scarf, --buddy-suit) feed its gradients.
 */
export function CapybaraArt({ className }: { className?: string }) {
  return <CapybaraVectorFallback className={className} />;
}
