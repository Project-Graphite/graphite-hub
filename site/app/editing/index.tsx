import { Fragment, type ElementType, type ReactNode } from 'react';
import type { KeyOfKind } from '../settings';
import { visible } from '../site';
import type { EditableImageProps } from './EditableImage';
import type { EditableTextProps } from './EditableText';
import { useEditKit, useSetting } from './EditProvider';

export {
  EditProvider,
  EverySetting,
  PageTools,
  useEditKit,
  useEditToggle,
  usePendingProfile,
  usePendingProject,
  useSetting,
  useSettings,
  type EditHandle,
} from './EditProvider';
export type { ProfileEditor } from './ProfileBlocks';
export type { ProjectEditor } from './ProjectEditing';

export function SettingText({
  setting,
  as: Tag = 'span',
  className,
}: {
  setting: KeyOfKind<'text'>;
  as?: ElementType;
  className?: string;
}) {
  const value = useSetting(setting);
  const kit = useEditKit();
  if (kit) {
    return <kit.TextSetting setting={setting} as={Tag} className={className} />;
  }
  return value ? <Tag className={className}>{value}</Tag> : null;
}

export function SettingOrder({
  setting,
  layout,
  labels,
  render,
}: {
  setting: KeyOfKind<'order'>;
  layout: 'block' | 'inline';
  labels: Record<string, string>;
  render: (id: string) => ReactNode;
}) {
  const shown = visible(useSetting(setting));
  const kit = useEditKit();
  if (kit) {
    return <kit.OrderSetting setting={setting} layout={layout} labels={labels} render={render} />;
  }
  return shown.map((id) => <Fragment key={id}>{render(id)}</Fragment>);
}

export function EditText(props: EditableTextProps) {
  const kit = useEditKit();
  if (kit) {
    return <kit.EditableText {...props} />;
  }
  const { value, as: Tag = 'span', className } = props;
  return value ? <Tag className={className}>{value}</Tag> : null;
}

export function EditImage(props: EditableImageProps) {
  const kit = useEditKit();
  return kit ? <kit.EditableImage {...props} /> : props.children;
}
