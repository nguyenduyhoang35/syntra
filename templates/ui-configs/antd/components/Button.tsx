import { Button as AntButton, ButtonProps as AntButtonProps } from 'antd';

export type ButtonProps = AntButtonProps;

export function Button({ children, ...props }: ButtonProps) {
  return <AntButton {...props}>{children}</AntButton>;
}
