import type { ColorValue } from "react-native";
import Svg, { Path } from "react-native-svg";
import { withUniwind } from "uniwind";

const ThemedPath = withUniwind(Path);

export function T3Wordmark(props: {
  readonly height: number;
  readonly color?: ColorValue;
  readonly colorClassName?: string;
}) {
  const aspectRatio = 79 / 93;
  return (
    <Svg
      accessibilityLabel="Bonfire"
      height={props.height}
      width={props.height * aspectRatio}
      viewBox="9 2 79 93"
    >
      <ThemedPath
        d="M48 70C30 70 16 64 16 50C16 38 25 32 23 19C30 23 34 29 34 34C35 20 53 15 55 2C65 19 48 28 55 40C60 37 66 29 65 21C79 31 83 43 79 54C75 65 63 70 48 70Z M48 70C38 70 32 64 33 57C33 50 40 45 41 39C45 44 44 49 46 51C50 47 53 43 54 39C63 50 66 58 60 65C57 69 52 70 48 70Z M9 74L13 67L45 75L31 81L12 77ZM63 81L87 87L84 94L50 86Z M9 87L83 66L88 73L13 95Z"
        color={props.color}
        colorClassName={props.colorClassName}
        fill="currentColor"
        fillRule="evenodd"
      />
    </Svg>
  );
}
