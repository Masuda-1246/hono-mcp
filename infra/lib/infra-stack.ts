import * as cdk from 'aws-cdk-lib'
import { Construct } from 'constructs'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2'
import * as integrations from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs'
import * as path from 'path'

export class MyAppStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props)

    const fn = new NodejsFunction(this, 'lambda', {
      entry: '../mcp/src/index.ts',
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
    })
    fn.addFunctionUrl({
      authType: lambda.FunctionUrlAuthType.NONE,
    })
    // HTTP API Gatewayの作成
    const httpApi = new apigwv2.HttpApi(this, 'myHttpApi', {
      apiName: 'hono-mcp',
      defaultIntegration: new integrations.HttpLambdaIntegration('LambdaIntegration', fn),
    })

    new cdk.CfnOutput(this, 'HttpApiUrl', {
      value: httpApi.url || '',
    })
  }
}