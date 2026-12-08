import { Input as SemanticInput, InputProps as SemanticInputProps } from 'semantic-ui-react';

export type InputProps = SemanticInputProps;

export function Input(props: InputProps) {
  return <SemanticInput {...props} />;
}
