using System;
using System.IO;
using System.Reflection;
class InvokeCompiler {
    static int Main(string[] args) {
        string[] compilerArgs = new string[args.Length - 1];
        Array.Copy(args, 1, compilerArgs, 0, compilerArgs.Length);
        var entryPoint = Assembly.LoadFrom(Path.GetFullPath(args[0])).EntryPoint;
        var result = entryPoint.Invoke(null, new object[] { compilerArgs });
        return result is int ? (int) result : 0;
    }
}
