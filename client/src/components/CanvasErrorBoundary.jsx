import React from "react";

export function WebGLAlert({ children }) {
  return (
    <div className="webgl-error" role="alert">
      {children}
    </div>
  );
}

export default class CanvasErrorBoundary extends React.Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <WebGLAlert>
          The 3D view could not start. Check that hardware acceleration is turned on in your
          browser, then reload. The other tools still work.
        </WebGLAlert>
      );
    }

    return this.props.children;
  }
}
