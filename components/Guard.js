'use client';
import { Component } from 'react';

// When one part of the page cannot be drawn, only this part is replaced, and everything around it goes on. A new value of
// `again` gives it another try: a message that is still growing may be fine a moment later.
export default class Guard extends Component {
  state = { error: null, again: this.props.again };
  static getDerivedStateFromError(error) { return { error }; }
  static getDerivedStateFromProps(props, state) { return props.again === state.again ? null : { error: null, again: props.again }; }
  render() { return this.state.error ? this.props.instead(this.state.error) : this.props.children; }
}
