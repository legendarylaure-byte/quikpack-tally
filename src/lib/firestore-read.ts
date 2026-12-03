const READ_TIMEOUT_MS = 8_000;

export class FirestoreTimeoutError extends Error {
  readonly code = 8;

  constructor() {
    super("Firestore read timed out.");
    this.name = "FirestoreTimeoutError";
  }
}

export function withFirestoreReadTimeout<T>(
  read: Promise<T>,
  ms = READ_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new FirestoreTimeoutError()), ms);
    read.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
