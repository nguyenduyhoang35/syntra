import { Button as ChakraButton, ButtonProps as ChakraButtonProps } from '@chakra-ui/react';

export type ButtonProps = ChakraButtonProps;

export function Button({ children, ...props }: ButtonProps) {
  return <ChakraButton {...props}>{children}</ChakraButton>;
}
