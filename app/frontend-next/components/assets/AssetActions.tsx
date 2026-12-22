import { Archive, Edit3 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { Asset } from "@/lib/types";

export function assetLabel(asset: Asset) {
  return asset.asset_tag ? `${asset.name} (${asset.asset_tag})` : asset.name;
}

export interface AssetActionHandlers {
  onEdit: (asset: Asset) => void;
  onRetire: (asset: Asset) => void;
}

export function AssetActions({ asset, onEdit, onRetire }: AssetActionHandlers & { asset: Asset }) {
  const name = assetLabel(asset);
  return (
    <div className="mt-4 flex gap-2 border-t border-linen-300 pt-3 md:mt-0 md:gap-1 md:border-0 md:pt-0">
      <Button
        size="sm"
        variant="secondary"
        className="flex-1 md:flex-none"
        leadingIcon={<Edit3 className="h-3.5 w-3.5" />}
        aria-label={`Edit ${name}`}
        aria-haspopup="dialog"
        onClick={() => onEdit(asset)}
      >
        Edit
      </Button>
      {asset.status !== "Retired" && (
        <Button
          size="sm"
          variant="ghost"
          className="flex-1 md:flex-none"
          leadingIcon={<Archive className="h-3.5 w-3.5" />}
          aria-label={`Retire ${name}`}
          aria-haspopup="dialog"
          onClick={() => onRetire(asset)}
        >
          Retire
        </Button>
      )}
    </div>
  );
}
