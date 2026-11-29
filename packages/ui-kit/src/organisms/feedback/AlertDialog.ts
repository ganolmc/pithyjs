/** @codex
{
  "id": "pithy.ui-kit.alert-dialog",
  "title": "<AlertDialog> Confirmation Component",
  "category": "feature",
  "risk": "medium"
}
*/

import { html } from '@pithyjs/core';
import { Button, type ButtonProps } from '../../atoms/actions/button/Button';
import { Heading } from '../../atoms/content/heading/Heading';
import { Icon } from '../../atoms/content/icon/Icon';
import { Text } from '../../atoms/content/text/Text';
import { type Reactive } from '../../shared/clickable';
import { Modal } from './Modal';

let uid = 0;

/** @codexApi {"parent":"pithy.ui-kit.alert-dialog","name":"AlertTone","stability":"stable","signature":"type AlertTone = 'info' | 'warning' | 'danger'"} */
export type AlertTone = 'info' | 'warning' | 'danger';

const TONE_COLOR: Record<AlertTone, ButtonProps['color']> = {
  info: 'info',
  warning: 'warning',
  danger: 'danger',
};

/** @codexApi {"parent":"pithy.ui-kit.alert-dialog","name":"AlertDialogProps","stability":"stable","signature":"interface AlertDialogProps"} */
export interface AlertDialogProps {
  open: Reactive<boolean>;
  onClose: () => void;
  title: string;
  message: string | (() => string);
  tone?: AlertTone;
  icon?: string;
  onConfirm?: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
  dialogId?: string;
}

/** @codexApi {"parent":"pithy.ui-kit.alert-dialog","name":"AlertDialog","stability":"stable","signature":"(props: AlertDialogProps) => { el: HTMLElement; destroy: () => void }"} */
export function AlertDialog(props: AlertDialogProps): {
  el: HTMLElement;
  destroy: () => void;
} {
  const {
    open,
    onClose,
    title,
    message,
    tone = 'info',
    icon,
    onConfirm,
    cancelLabel = 'Cancel',
    dialogId,
  } = props;
  const titleId = `ui-alert-title-${uid++}`;
  const hasCancel = onConfirm !== undefined;
  const hasIcon = icon !== undefined;
  const confirmColor = TONE_COLOR[tone];
  const confirmLabel = props.confirmLabel ?? (onConfirm ? 'Confirm' : 'OK');

  const confirm = () => {
    onConfirm?.();
    onClose();
  };

  return Modal({
    open,
    onClose,
    role: 'alertdialog',
    closeOnBackdrop: false,
    title,
    titleId,
    dialogId,
    initialFocus: dialog =>
      dialog.querySelector<HTMLElement>('.ui-alert-cancel, .ui-alert-confirm'),
    content: () =>
      html`
        <div class="ui-alert-dialog" [data-tone]="tone">
          <div class="ui-alert-head">
            <span class="ui-alert-icon" @if="hasIcon" aria-hidden="true">
              <Icon name="icon" decorative="true" size="'sm'" />
            </span>
            <Heading
              level="2"
              size="'sm'"
              weight="'semibold'"
              [id]="titleId"
              text="title"
            />
          </div>
          <Text size="'sm'" color="'text-muted'" text="message" />
          <div class="ui-alert-actions">
            <Button
              class="ui-alert-cancel"
              @if="hasCancel"
              variant="'ghost'"
              size="'sm'"
              @click="onClose"
              text="cancelLabel"
            />
            <Button
              class="ui-alert-confirm"
              variant="'solid'"
              color="confirmColor"
              size="'sm'"
              @click="confirm"
              text="confirmLabel"
            />
          </div>
        </div>
      `,
  });
}
