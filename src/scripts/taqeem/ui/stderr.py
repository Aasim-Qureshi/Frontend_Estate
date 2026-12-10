"""stdout carries the worker's JSON protocol, so all diagnostic prints go to stderr."""
import functools
import sys

print = functools.partial(print, file=sys.stderr, flush=True)
