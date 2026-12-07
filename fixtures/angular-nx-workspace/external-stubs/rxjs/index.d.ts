export interface Observable<T> {
  subscribe(observer: (value: T) => void): void;
}

export declare function of<T>(value: T): Observable<T>;
