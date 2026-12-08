import { Button as SemanticButton, ButtonProps as SemanticButtonProps } from 'semantic-ui-react';

export type ButtonProps = SemanticButtonProps;

export function Button({ children, ...props }: ButtonProps) {
  return <SemanticButton {...props}>{children}</SemanticButton>;
}
