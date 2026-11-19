import { useRef, useState, type DragEvent, type ReactNode } from 'react';

const TYPES = 'image/jpeg,image/png,image/webp,image/gif';

export interface EditableImageProps {
  label: string;
  store: (file: File) => Promise<unknown>;
  remove?: { label: string; act: () => void };
  tools?: ReactNode;
  className?: string;
  multiple?: boolean;
  children?: ReactNode;
}

export function EditableImage({
  label,
  store,
  remove,
  tools,
  className = '',
  multiple = false,
  children,
}: EditableImageProps) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const take = async (files: FileList | null) => {
    for (const file of [...(files ?? [])].slice(0, multiple ? 12 : 1)) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      await store(file);
      setPreview(null);
      URL.revokeObjectURL(url);
    }
  };
  const dragging = (event: DragEvent) => {
    if (event.dataTransfer.types.includes('Files')) {
      event.preventDefault();
      setOver(event.type !== 'dragleave');
    }
  };

  return (
    <div
      className={`edit-image ${className}`}
      data-over={over || undefined}
      data-busy={preview ? '' : undefined}
      data-empty={children ? undefined : ''}
      onDragEnter={dragging}
      onDragOver={dragging}
      onDragLeave={dragging}
      onDrop={(event) => {
        dragging(event);
        setOver(false);
        void take(event.dataTransfer.files);
      }}
    >
      {children}
      <button
        type="button"
        className="edit-image-drop"
        aria-label={`${children ? 'Replace' : 'Add'} ${label}: choose a file, or drop one here`}
        onClick={() => input.current?.click()}
      >
        {!children && <span>Drop {label}, or click to choose one</span>}
        {preview && (
          <span className="edit-image-preview" style={{ backgroundImage: `url(${preview})` }} />
        )}
      </button>
      {(remove || tools) && (
        <span className="edit-image-tools">
          {tools}
          {remove && (
            <button type="button" onClick={remove.act}>
              {remove.label}
            </button>
          )}
        </span>
      )}
      <input
        ref={input}
        type="file"
        accept={TYPES}
        multiple={multiple}
        hidden
        onChange={(event) => {
          void take(event.currentTarget.files);
          event.currentTarget.value = '';
        }}
      />
    </div>
  );
}
